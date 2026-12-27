package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	goruntime "runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"heiclens/internal/cache"
	"heiclens/internal/gallery"
	"heiclens/internal/magick"
	"heiclens/internal/version"

	runtime "github.com/wailsapp/wails/v2/pkg/runtime"
)

type appError struct {
	Code   string
	Detail string
}

func (e *appError) Error() string { return e.Code + ": " + e.Detail }

type convertCall struct {
	done chan struct{}
	out  string
	err  error
}

type thumbCall struct {
	done chan struct{}
	err  error
}

type App struct {
	ctx                        context.Context
	store                      *cache.Store
	startErr                   error
	mu                         sync.Mutex
	inflight                   map[string]*convertCall
	thumbMu                    sync.Mutex
	thumbInflight              map[string]*thumbCall
	gate                       *conversionGate
	meta                       *metaCache
	trimMu                     sync.Mutex
	openMu                     sync.Mutex
	pendingOpen                []string
	watchMu                    sync.Mutex
	watchStop                  chan struct{}
	watchDir                   string
	logMu                      sync.Mutex
	geomMu                     sync.Mutex
	geomW, geomH, geomX, geomY int // кэш геометрии: beforeClose не имеет права звать runtime
}

var errPrefetchCanceled = errors.New("prefetch canceled")

func NewApp(baseDir string) *App {
	a := &App{
		inflight:      make(map[string]*convertCall),
		thumbInflight: make(map[string]*thumbCall),
		gate:          newConversionGate(),
		meta:          newMetaCache(),
	}
	s, err := cache.Open(baseDir)
	if err != nil {
		a.startErr = err
		return a
	}
	a.store = s
	return a
}

func exeDir() string {
	if exe, err := os.Executable(); err == nil {
		return filepath.Dir(exe)
	}
	wd, _ := os.Getwd()
	return wd
}

// firstOpenArg выбирает первый существующий путь из аргументов командной строки.
func firstOpenArg(args []string, workingDir string) string {
	for _, arg := range args {
		if arg == "" || strings.HasPrefix(arg, "-") {
			continue
		}
		p := arg
		if !filepath.IsAbs(p) && workingDir != "" {
			p = filepath.Join(workingDir, p)
		}
		if abs, err := filepath.Abs(p); err == nil {
			p = abs
		}
		if fi, err := os.Stat(p); err == nil && (fi.IsDir() || fi.Mode().IsRegular()) {
			return p
		}
	}
	return ""
}

// SetInitialPath — путь, переданный при первом запуске (CLI / «Открыть с помощью»).
func (a *App) SetInitialPath(path string) {
	if path == "" {
		return
	}
	a.openMu.Lock()
	a.pendingOpen = append(a.pendingOpen, path)
	a.openMu.Unlock()
}

// HandleSecondInstance вызывается Wails в уже запущенном экземпляре при попытке
// открыть второй: разворачивает окно и ставит путь из аргументов в очередь.
func (a *App) HandleSecondInstance(args []string, workingDir string) {
	if a.ctx != nil {
		runtime.WindowUnminimise(a.ctx)
		runtime.Show(a.ctx)
	}
	p := firstOpenArg(args, workingDir)
	if p == "" {
		return
	}
	a.openMu.Lock()
	a.pendingOpen = append(a.pendingOpen, p)
	a.openMu.Unlock()
	if a.ctx != nil {
		runtime.EventsEmit(a.ctx, "open-path")
	}
}

// TakeOpenPath забирает следующий путь из очереди внешних open-запросов.
func (a *App) TakeOpenPath() string {
	a.openMu.Lock()
	defer a.openMu.Unlock()
	if len(a.pendingOpen) == 0 {
		return ""
	}
	p := a.pendingOpen[0]
	a.pendingOpen = a.pendingOpen[1:]
	return p
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	if a.store == nil {
		return
	}
	_, _ = a.store.Purge(7 * 24 * time.Hour)
	a.ensureDefaults()
	go a.geomWatcher()
	if v, ok, err := a.store.GetSetting("cache.max_mb"); err == nil && ok {
		if mb, err := strconv.Atoi(v); err == nil && mb > 0 {
			_, _ = a.store.TrimToBytes(int64(mb) << 20)
		}
	}
	a.restoreWindowState()
}

// geomWatcher снимает геометрию окна раз в 2 с в фоне: вызовы runtime.Window*
// из OnBeforeClose дедлочат UI-поток Windows.
func (a *App) geomWatcher() {
	t := time.NewTicker(2 * time.Second)
	defer t.Stop()
	for range t.C {
		if a.ctx == nil {
			continue
		}
		w, h := runtime.WindowGetSize(a.ctx)
		x, y := runtime.WindowGetPosition(a.ctx)
		if w <= 0 || h <= 0 {
			continue
		}
		a.geomMu.Lock()
		a.geomW, a.geomH, a.geomX, a.geomY = w, h, x, y
		a.geomMu.Unlock()
	}
}

// ensureDefaults записывает значения по умолчанию при первом запуске.
func (a *App) ensureDefaults() {
	defaults := map[string]string{
		"jpeg.quality":        "80",
		"cache.max_mb":        "100",
		"cache.purge_on_exit": "1",
		"slideshow.sec":       "3",
		"log.enabled":         "0",
	}
	for k, v := range defaults {
		if _, ok, _ := a.store.GetSetting(k); !ok {
			_ = a.store.SetSetting(k, v)
		}
	}
}

func (a *App) restoreWindowState() {
	getInt := func(key string) (int, bool) {
		v, ok, err := a.store.GetSetting(key)
		if err != nil || !ok {
			return 0, false
		}
		n, err := strconv.Atoi(v)
		return n, err == nil
	}
	if w, okW := getInt("win.w"); okW {
		if h, okH := getInt("win.h"); okH && w >= 800 && h >= 600 {
			runtime.WindowSetSize(a.ctx, w, h)
		}
	}
	x, okX := getInt("win.x")
	y, okY := getInt("win.y")
	// sanity: не уводим окно за пределы разумных координат (смена мониторов)
	if okX && okY && x > -16384 && y > -16384 && x < 16384 && y < 16384 {
		runtime.WindowSetPosition(a.ctx, x, y)
	}
}

// beforeClose сохраняет геометрию из кэша (без вызовов runtime!) и чистит кэш по настройке.
func (a *App) beforeClose(ctx context.Context) bool {
	if a.store != nil {
		a.geomMu.Lock()
		w, h, x, y := a.geomW, a.geomH, a.geomX, a.geomY
		a.geomMu.Unlock()
		if w > 0 && h > 0 {
			_ = a.store.SetSetting("win.w", strconv.Itoa(w))
			_ = a.store.SetSetting("win.h", strconv.Itoa(h))
			_ = a.store.SetSetting("win.x", strconv.Itoa(x))
			_ = a.store.SetSetting("win.y", strconv.Itoa(y))
		}
		if v, ok, _ := a.store.GetSetting("cache.purge_on_exit"); ok && v == "1" {
			_, _ = a.store.PurgeAll()
		}
	}
	return false // закрытию не препятствуем
}

func (a *App) shutdown(ctx context.Context) {
	a.watchMu.Lock()
	if a.watchStop != nil {
		close(a.watchStop)
		a.watchStop = nil
	}
	a.watchMu.Unlock()
	if a.store != nil {
		_ = a.store.Close()
	}
}

// dirFingerprint возвращает снимок состава папки (имена/размер/mtime),
// чтобы watcher мог заметить добавление/удаление/изменение файлов.
func dirFingerprint(dir string) (string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return "", err
	}
	var b strings.Builder
	for _, e := range entries {
		fi, err := e.Info()
		if err != nil {
			continue
		}
		fmt.Fprintf(&b, "%s|%d|%d|%t\n", e.Name(), fi.Size(), fi.ModTime().UnixNano(), e.IsDir())
	}
	return b.String(), nil
}

// WatchFolder запускает фоновое наблюдение за папкой и шлёт событие
// `folder-changed` при изменении её содержимого. Предыдущее наблюдение заменяется.
func (a *App) WatchFolder(dir string) error {
	fi, err := os.Stat(dir)
	if err != nil || !fi.IsDir() {
		return &appError{Code: "fileNotFound", Detail: dir}
	}
	fp, err := dirFingerprint(dir)
	if err != nil {
		return &appError{Code: "dirListFailed", Detail: err.Error()}
	}
	a.watchMu.Lock()
	if a.watchStop != nil {
		close(a.watchStop)
	}
	stop := make(chan struct{})
	a.watchStop = stop
	a.watchDir = dir
	a.watchMu.Unlock()

	go func() {
		ticker := time.NewTicker(800 * time.Millisecond)
		defer ticker.Stop()
		last := fp
		for {
			select {
			case <-stop:
				return
			case <-ticker.C:
				cur, err := dirFingerprint(dir)
				if err != nil {
					continue
				}
				if cur != last {
					last = cur
					if a.ctx != nil {
						runtime.EventsEmit(a.ctx, "folder-changed", dir)
					}
				}
			}
		}
	}()
	return nil
}

type VersionInfo struct {
	Version string `json:"version"`
	Commit  string `json:"commit"`
	Date    string `json:"date"`
}

func (a *App) GetVersion() VersionInfo {
	return VersionInfo{Version: version.Version, Commit: version.Commit, Date: version.Date}
}

// Settings возвращает все настройки для диалога.
func (a *App) Settings() (map[string]string, error) {
	if a.store == nil {
		return map[string]string{}, nil
	}
	m, err := a.store.All()
	return m, err
}

// validateSettingValue проверяет и нормализует известные настройки.
// Неизвестные ключи (геометрия окна, last.path) сохраняются как есть.
func validateSettingValue(key, value string) (string, error) {
	value = strings.TrimSpace(value)
	fail := func() (string, error) {
		return "", &appError{Code: "invalidSetting", Detail: key + "=" + value}
	}
	switch key {
	case "jpeg.quality":
		n, err := strconv.Atoi(value)
		if err != nil || n < 1 || n > 100 {
			return fail()
		}
		return strconv.Itoa(n), nil
	case "cache.max_mb":
		n, err := strconv.Atoi(value)
		if err != nil || n < 0 {
			return fail()
		}
		return strconv.Itoa(n), nil
	case "cache.purge_on_exit":
		if value != "0" && value != "1" {
			return fail()
		}
		return value, nil
	case "slideshow.sec":
		n, err := strconv.Atoi(value)
		if err != nil || n < 1 || n > 60 {
			return fail()
		}
		return strconv.Itoa(n), nil
	case "log.enabled":
		if value != "0" && value != "1" {
			return fail()
		}
		return value, nil
	default:
		return value, nil
	}
}

// SetSettingValue сохраняет настройку из диалога. Смена качества чистит кэш,
// чтобы старые jpg не отдавались под новым качеством; смена лимита триммит сразу.
func (a *App) SetSettingValue(key, value string) error {
	if a.store == nil {
		return &appError{Code: "cacheFailed", Detail: "store not initialized"}
	}
	norm, err := validateSettingValue(key, value)
	if err != nil {
		return err
	}
	value = norm
	old, had, _ := a.store.GetSetting(key)
	if err := a.store.SetSetting(key, value); err != nil {
		return &appError{Code: "cacheFailed", Detail: err.Error()}
	}
	switch key {
	case "jpeg.quality":
		if had && old != value {
			_, _ = a.store.PurgeAll()
		}
	case "cache.max_mb":
		if mb, err := strconv.Atoi(value); err == nil && mb > 0 {
			_, _ = a.store.TrimToBytes(int64(mb) << 20)
		}
	}
	return nil
}

// OpenFileDialog открывает системный диалог выбора файла (HEIC/HEIF/AVIF).
func (a *App) OpenFileDialog() (string, error) {
	opts := runtime.OpenDialogOptions{
		Title: "Open HEIC/HEIF/AVIF/WEBP",
		Filters: []runtime.FileFilter{
			{DisplayName: "HEIC/HEIF/AVIF/WEBP", Pattern: "*.heic;*.heif;*.avif;*.webp"},
		},
	}
	if a.store != nil {
		if last, ok, _ := a.store.GetSetting("last.path"); ok {
			opts.DefaultDirectory = filepath.Dir(last)
		}
	}
	res, err := runtime.OpenFileDialog(a.ctx, opts)
	return res, err
}

// SaveJPG сохраняет сконвертированный кадр через системный диалог.
// Возвращает путь сохранения; пустая строка = пользователь отменил диалог.
func (a *App) SaveJPG(path string, frame, rotation int) (string, error) {
	if a.startErr != nil {
		return "", &appError{Code: "cacheFailed", Detail: a.startErr.Error()}
	}
	fi, err := os.Stat(path)
	if err != nil || fi.IsDir() {
		return "", &appError{Code: "fileNotFound", Detail: path}
	}

	out, err := a.ensureConverted(path, fi, false, frame, rotation)
	if err != nil {
		return "", err
	}

	defDir := ""
	if last, ok, _ := a.store.GetSetting("last.path"); ok {
		defDir = filepath.Dir(last)
	}
	base := strings.TrimSuffix(fi.Name(), filepath.Ext(fi.Name()))
	if frame > 0 {
		base = fmt.Sprintf("%s_frame%d", base, frame+1)
	}
	if rot := normalizeRotation(rotation); rot != 0 {
		base = fmt.Sprintf("%s_rot%d", base, rot)
	}
	dest, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title:            "Save as JPG",
		DefaultDirectory: defDir,
		DefaultFilename:  base + ".jpg",
		Filters:          []runtime.FileFilter{{DisplayName: "JPEG", Pattern: "*.jpg"}},
	})
	if err != nil {
		return "", &appError{Code: "saveFailed", Detail: err.Error()}
	}
	if dest == "" {
		return "", nil // отмена — не ошибка
	}
	data, err := os.ReadFile(out)
	if err != nil {
		return "", &appError{Code: "saveFailed", Detail: err.Error()}
	}
	if err := os.WriteFile(dest, data, 0o644); err != nil {
		return "", &appError{Code: "saveFailed", Detail: err.Error()}
	}
	return dest, nil
}

type UpdateInfo struct {
	HasUpdate   bool   `json:"hasUpdate"`
	Latest      string `json:"latest"`
	DownloadURL string `json:"downloadUrl"`
	Notes       string `json:"notes"`
}

// CheckUpdate опрашивает GitHub API. Любая сетевая/парсинг ошибка = no update (тихая).
func (a *App) CheckUpdate() UpdateInfo {
	if version.Version == "dev" {
		return UpdateInfo{}
	}
	client := &http.Client{Timeout: 5 * time.Second}
	req, err := http.NewRequestWithContext(a.ctx, "GET",
		"https://api.github.com/repos/asmadeusx/HEICLens/releases/latest", nil)
	if err != nil {
		return UpdateInfo{}
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "HEICLens/"+version.Version)

	resp, err := client.Do(req)
	if err != nil || resp.StatusCode != 200 {
		if resp != nil {
			resp.Body.Close()
		}
		return UpdateInfo{}
	}
	defer resp.Body.Close()

	var rel struct {
		TagName string `json:"tag_name"`
		Body    string `json:"body"`
		Assets  []struct {
			Name string `json:"name"`
			URL  string `json:"browser_download_url"`
		} `json:"assets"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&rel); err != nil {
		return UpdateInfo{}
	}
	latest := strings.TrimPrefix(rel.TagName, "v")
	if latest == version.Version || !isNewer(latest, version.Version) {
		return UpdateInfo{}
	}
	zip := ""
	for _, as := range rel.Assets {
		if strings.Contains(as.Name, "win-x64.zip") {
			zip = as.URL
			break
		}
	}
	return UpdateInfo{HasUpdate: true, Latest: latest, DownloadURL: zip, Notes: rel.Body}
}

func isNewer(remote, local string) bool {
	r := parseSemver(remote)
	l := parseSemver(local)
	for i := 0; i < 3; i++ {
		if r[i] != l[i] {
			return r[i] > l[i]
		}
	}
	return false
}

func parseSemver(v string) [3]int {
	var p [3]int
	v = strings.SplitN(v, "-", 2)[0]
	parts := strings.Split(v, ".")
	for i := 0; i < 3 && i < len(parts); i++ {
		n, _ := strconv.Atoi(parts[i])
		p[i] = n
	}
	return p
}

type OpenResult struct {
	Name  string `json:"name"`
	Prev  string `json:"prev"`
	Next  string `json:"next"`
	Index int    `json:"index"`
	Total int    `json:"total"`
}

// OpenHEIC возвращает метаданные навигации и запоминает последнюю папку.
// Конвертация выполняется отдельно через GetImage/GetImagePrefetch.
func (a *App) OpenHEIC(path string) (*OpenResult, error) {
	if a.startErr != nil {
		return nil, &appError{Code: "cacheFailed", Detail: a.startErr.Error()}
	}
	fi, err := os.Stat(path)
	if err != nil || fi.IsDir() {
		return nil, &appError{Code: "fileNotFound", Detail: path}
	}
	res := &OpenResult{
		Name:  fi.Name(),
		Index: -1,
	}
	if items, err := gallery.List(filepath.Dir(path)); err == nil {
		res.Prev, res.Next, res.Index, res.Total = gallery.Nav(items, path)
	}
	_ = a.store.SetSetting("last.path", path)
	return res, nil
}

// GetImage возвращает URL сконвертированного кадра (foreground-приоритет).
func (a *App) GetImage(path string, frame, rotation int) (string, error) {
	return a.imageURL(path, false, frame, rotation)
}

// GetImagePrefetch — фоновый prefetch первого кадра соседей: не конкурирует с текущим.
func (a *App) GetImagePrefetch(path string) (string, error) {
	return a.imageURL(path, true, 0, 0)
}

func (a *App) imageURL(path string, background bool, frame, rotation int) (string, error) {
	if a.startErr != nil {
		return "", &appError{Code: "cacheFailed", Detail: a.startErr.Error()}
	}
	fi, err := os.Stat(path)
	if err != nil || fi.IsDir() {
		return "", &appError{Code: "fileNotFound", Detail: path}
	}
	out, err := a.ensureConverted(path, fi, background, frame, rotation)
	if err != nil {
		return "", err
	}
	return "/__img/" + filepath.Base(out) + "?q=" + strconv.Itoa(a.jpegQuality()), nil
}

// GetThumb возвращает URL миниатюры; генерит при отсутствии (детерминированный путь).
func (a *App) GetThumb(path string) (string, error) {
	if a.startErr != nil {
		return "", &appError{Code: "cacheFailed", Detail: a.startErr.Error()}
	}
	fi, err := os.Stat(path)
	if err != nil || fi.IsDir() {
		return "", &appError{Code: "fileNotFound", Detail: path}
	}
	tp := filepath.Join(a.store.Dir(), cacheName(path, fi)+"_thumb.jpg")
	if !fileNonEmpty(tp) {
		if err := a.ensureThumb(path, tp); err != nil {
			return "", err
		}
		_ = a.store.RegisterThumb(tp)
		a.trimCache(tp)
	} else {
		_ = a.store.RegisterThumb(tp) // touch для LRU
	}
	return "/__img/" + filepath.Base(tp), nil
}

// GetPreview возвращает URL уменьшенного кадра для быстрого показа (foreground).
func (a *App) GetPreview(path string, frame, rotation int) (string, error) {
	return a.previewURL(path, frame, rotation, false)
}

// GetPreviewPrefetch — фоновый прогрев превью соседей (первый кадр).
func (a *App) GetPreviewPrefetch(path string) (string, error) {
	return a.previewURL(path, 0, 0, true)
}

func (a *App) previewURL(path string, frame, rotation int, background bool) (string, error) {
	if a.startErr != nil {
		return "", &appError{Code: "cacheFailed", Detail: a.startErr.Error()}
	}
	fi, err := os.Stat(path)
	if err != nil || fi.IsDir() {
		return "", &appError{Code: "fileNotFound", Detail: path}
	}
	storeKey := mediaStoreKey(path, frame, rotation)
	pp := filepath.Join(a.store.Dir(), cacheNameKey(storeKey, fi)+"_preview.jpg")
	if !fileNonEmpty(pp) {
		if err := a.ensureDerived(path, pp, func(src, dst string) error {
			return a.generatePreview(src, dst, frame, rotation, background)
		}); err != nil {
			return "", err
		}
		_ = a.store.RegisterThumb(pp)
		a.trimCache(pp)
	} else {
		_ = a.store.RegisterThumb(pp) // touch для LRU
	}
	return "/__img/" + filepath.Base(pp), nil
}

func fileNonEmpty(p string) bool {
	fi, err := os.Stat(p)
	return err == nil && !fi.IsDir() && fi.Size() > 0
}

// ensureThumb — single-flight + атомарная запись миниатюры (temp → rename).
func (a *App) ensureThumb(src, dst string) error {
	return a.ensureDerived(src, dst, a.generateThumb)
}

// ensureDerived — общий single-flight для миниатюр/превью.
func (a *App) ensureDerived(src, dst string, gen func(src, dst string) error) error {
	for {
		if fileNonEmpty(dst) {
			return nil
		}
		a.thumbMu.Lock()
		if call, busy := a.thumbInflight[dst]; busy {
			a.thumbMu.Unlock()
			<-call.done
			if call.err != nil {
				if errors.Is(call.err, errPrefetchCanceled) {
					continue // фоновый лидер отменён — пробуем сами (или отменимся снова)
				}
				return call.err
			}
			continue
		}
		call := &thumbCall{done: make(chan struct{})}
		a.thumbInflight[dst] = call
		a.thumbMu.Unlock()

		err := gen(src, dst)
		a.thumbMu.Lock()
		call.err = err
		delete(a.thumbInflight, dst)
		a.thumbMu.Unlock()
		close(call.done)
		return err
	}
}

func (a *App) generatePreview(src, dst string, frame, rotation int, background bool) error {
	ctx := context.Background()
	if background {
		if !a.gate.acquireBG() {
			return errPrefetchCanceled
		}
		bgCtx, cancel := context.WithCancel(context.Background())
		ctx = bgCtx
		a.gate.setBGCancel(cancel)
		defer func() {
			a.gate.clearBGCancel()
			cancel()
			a.gate.releaseBG()
		}()
	} else {
		a.gate.acquireFG()
		defer a.gate.releaseFG()
	}
	mp, err := magick.Find()
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(a.store.Dir(), "prev-*.jpg")
	if err != nil {
		return &appError{Code: "cacheFailed", Detail: err.Error()}
	}
	tmp := f.Name()
	_ = f.Close()
	if err := magick.PreviewContext(ctx, mp, src, tmp, frame, rotation); err != nil {
		_ = os.Remove(tmp)
		if errors.Is(err, magick.ErrCanceled) {
			return errPrefetchCanceled
		}
		a.logError("preview "+src, err)
		return err
	}
	if err := os.Rename(tmp, dst); err != nil {
		_ = os.Remove(tmp)
		if fileNonEmpty(dst) {
			return nil
		}
		return &appError{Code: "cacheFailed", Detail: err.Error()}
	}
	return nil
}

func (a *App) generateThumb(src, dst string) error {
	a.gate.acquireThumb()
	defer a.gate.releaseThumb()

	mp, err := magick.Find()
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(a.store.Dir(), "thumb-*.jpg")
	if err != nil {
		return &appError{Code: "cacheFailed", Detail: err.Error()}
	}
	tmp := f.Name()
	_ = f.Close()
	if err := magick.Thumb(mp, src, tmp); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	if err := os.Rename(tmp, dst); err != nil {
		_ = os.Remove(tmp)
		if fileNonEmpty(dst) {
			return nil // другой экземпляр уже записал миниатюру
		}
		return &appError{Code: "cacheFailed", Detail: err.Error()}
	}
	return nil
}

// GetExif возвращает EXIF-свойства файла для панели сведений (LRU-кэш по mtime+size).
func (a *App) GetExif(path string) (map[string]string, error) {
	if a.startErr != nil {
		return nil, &appError{Code: "cacheFailed", Detail: a.startErr.Error()}
	}
	fi, err := os.Stat(path)
	if err != nil || fi.IsDir() {
		return nil, &appError{Code: "fileNotFound", Detail: path}
	}
	stamp := fileStamp(fi)
	if m, ok := a.meta.getExif(path, stamp); ok {
		return m, nil
	}
	mp, err := magick.Find()
	if err != nil {
		return nil, err
	}
	data, err := magick.Exif(mp, path)
	if err != nil {
		a.logError("exif "+path, err)
		return nil, err
	}
	a.meta.setExif(path, stamp, data)
	return data, nil
}

// GetFrameCount возвращает количество кадров в контейнере (для burst/Live Photo).
func (a *App) GetFrameCount(path string) (int, error) {
	if a.startErr != nil {
		return 0, &appError{Code: "cacheFailed", Detail: a.startErr.Error()}
	}
	fi, err := os.Stat(path)
	if err != nil || fi.IsDir() {
		return 0, &appError{Code: "fileNotFound", Detail: path}
	}
	stamp := fileStamp(fi)
	if n, ok := a.meta.getFrames(path, stamp); ok {
		return n, nil
	}
	mp, err := magick.Find()
	if err != nil {
		return 0, err
	}
	n, err := magick.FrameCount(mp, path)
	if err != nil {
		return 0, err
	}
	a.meta.setFrames(path, stamp, n)
	return n, nil
}

// FindLiveVideo возвращает путь соседнего MOV/MP4 для Live Photo; "" = не найдено.
// Одна строка вместо (string,bool): Wails сводит множественные возвраты к union.
func (a *App) FindLiveVideo(path string) (string, error) {
	v, _ := gallery.FindLiveVideo(path)
	return v, nil
}

// OpenWithSystem открывает видео Live Photo системным плеером (ShellExecuteW).
func (a *App) OpenWithSystem(path string) error {
	fi, err := os.Stat(path)
	if err != nil || fi.IsDir() {
		return &appError{Code: "fileNotFound", Detail: path}
	}
	ext := strings.ToLower(filepath.Ext(path))
	if ext != ".mov" && ext != ".mp4" {
		return &appError{Code: "openFailed", Detail: "unsupported file type: " + ext}
	}
	if err := openWithSystem(path); err != nil {
		return &appError{Code: "openFailed", Detail: err.Error()}
	}
	return nil
}

// CopyText копирует произвольный текст в системный буфер обмена.
func (a *App) CopyText(text string) error {
	if text == "" {
		return &appError{Code: "copyFailed", Detail: "empty text"}
	}
	if a.ctx == nil {
		return &appError{Code: "copyFailed", Detail: "app not started"}
	}
	if err := runtime.ClipboardSetText(a.ctx, text); err != nil {
		return &appError{Code: "copyFailed", Detail: err.Error()}
	}
	return nil
}

// CopyPath копирует путь текущего файла в системный буфер обмена.
func (a *App) CopyPath(path string) error {
	return a.CopyText(path)
}

// OpenInExplorer открывает проводник с выделением файла/папки.
func (a *App) OpenInExplorer(path string) error {
	if _, err := os.Stat(path); err != nil {
		return &appError{Code: "fileNotFound", Detail: path}
	}
	if err := revealInExplorer(path); err != nil {
		return &appError{Code: "explorerFailed", Detail: err.Error()}
	}
	return nil
}

// DeleteFile перемещает файл в корзину Windows (с возможностью восстановления).
func (a *App) DeleteFile(path string) error {
	fi, err := os.Stat(path)
	if err != nil || fi.IsDir() {
		return &appError{Code: "fileNotFound", Detail: path}
	}
	if err := moveToRecycleBin(path); err != nil {
		return &appError{Code: "deleteFailed", Detail: err.Error()}
	}
	return nil
}

// logError пишет ошибку в .cache/heiclens.log, если пользователь включил лог.
func (a *App) logError(scope string, err error) {
	if err == nil || a.store == nil {
		return
	}
	if v, ok, _ := a.store.GetSetting("log.enabled"); !ok || v != "1" {
		return
	}
	a.logMu.Lock()
	defer a.logMu.Unlock()
	path := filepath.Join(a.store.Dir(), "heiclens.log")
	if fi, err := os.Stat(path); err == nil && fi.Size() > 512*1024 {
		_ = os.Rename(path, path+".1")
	}
	f, openErr := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if openErr != nil {
		return
	}
	defer f.Close()
	_, _ = fmt.Fprintf(f, "%s [%s] %v\n", time.Now().Format(time.RFC3339), scope, err)
}

// DiagnosticsText собирает текстовый отчёт об окружении, кэше и последних ошибках.
func (a *App) DiagnosticsText() string {
	var b strings.Builder
	fmt.Fprintf(&b, "HEICLens diagnostics\n")
	fmt.Fprintf(&b, "Generated: %s\n", time.Now().Format(time.RFC3339))
	fmt.Fprintf(&b, "Version: %s (commit %s, date %s)\n", version.Version, version.Commit, version.Date)
	fmt.Fprintf(&b, "Runtime: %s %s/%s\n", goruntime.Version(), goruntime.GOOS, goruntime.GOARCH)
	fmt.Fprintf(&b, "WebView2: %s\n", webview2Version())

	b.WriteString("\nHealth:\n")
	if issues := a.Health(); len(issues) == 0 {
		b.WriteString("  OK\n")
	} else {
		for _, issue := range issues {
			fmt.Fprintf(&b, "  - %s\n", issue)
		}
	}

	b.WriteString("\nSettings:\n")
	if a.store != nil {
		if all, err := a.store.All(); err == nil {
			keys := make([]string, 0, len(all))
			for k := range all {
				if k == "last.path" {
					continue // не светим пользовательский путь
				}
				keys = append(keys, k)
			}
			sort.Strings(keys)
			for _, k := range keys {
				fmt.Fprintf(&b, "  %s=%s\n", k, all[k])
			}
		} else {
			fmt.Fprintf(&b, "  error: %v\n", err)
		}
	} else {
		b.WriteString("  (store unavailable)\n")
	}

	b.WriteString("\nCache:\n")
	if a.store == nil {
		b.WriteString("  (cache unavailable)\n")
	} else {
		fmt.Fprintf(&b, "  dir: %s\n", a.store.Dir())
		entries, err := os.ReadDir(a.store.Dir())
		if err != nil {
			fmt.Fprintf(&b, "  error: %v\n", err)
		} else {
			var jpg, thumb, preview int
			var jpgSize, thumbSize, previewSize int64
			for _, e := range entries {
				if e.IsDir() {
					continue
				}
				fi, err := e.Info()
				if err != nil {
					continue
				}
				name := strings.ToLower(e.Name())
				switch {
				case strings.HasSuffix(name, "_thumb.jpg"):
					thumb++
					thumbSize += fi.Size()
				case strings.HasSuffix(name, "_preview.jpg"):
					preview++
					previewSize += fi.Size()
				case strings.HasSuffix(name, ".jpg"):
					jpg++
					jpgSize += fi.Size()
				}
			}
			fmt.Fprintf(&b, "  jpg: %d files, %d bytes\n", jpg, jpgSize)
			fmt.Fprintf(&b, "  thumbs: %d files, %d bytes\n", thumb, thumbSize)
			fmt.Fprintf(&b, "  previews: %d files, %d bytes\n", preview, previewSize)
		}
		logPath := filepath.Join(a.store.Dir(), "heiclens.log")
		if fi, err := os.Stat(logPath); err == nil && fi.Size() > 0 {
			b.WriteString("\nRecent errors (tail):\n")
			data, _ := os.ReadFile(logPath)
			if len(data) > 4000 {
				data = data[len(data)-4000:]
			}
			b.Write(data)
			if len(data) > 0 && data[len(data)-1] != '\n' {
				b.WriteString("\n")
			}
		}
	}
	return b.String()
}

// ExportDiagnostics предлагает сохранить отчёт диагностики в файл.
func (a *App) ExportDiagnostics() (string, error) {
	if a.startErr != nil {
		return "", &appError{Code: "cacheFailed", Detail: a.startErr.Error()}
	}
	dest, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title:           "Export HEICLens diagnostics",
		DefaultFilename: "HEICLens-diagnostics.txt",
		Filters:         []runtime.FileFilter{{DisplayName: "Text", Pattern: "*.txt"}},
	})
	if err != nil {
		return "", &appError{Code: "saveFailed", Detail: err.Error()}
	}
	if dest == "" {
		return "", nil
	}
	if err := os.WriteFile(dest, []byte(a.DiagnosticsText()), 0o644); err != nil {
		return "", &appError{Code: "saveFailed", Detail: err.Error()}
	}
	return dest, nil
}

// Health возвращает список проблем окружения (кэш/движок) для показа при старте.
func (a *App) Health() []string {
	var issues []string
	if a.startErr != nil {
		issues = append(issues, "cacheFailed: "+a.startErr.Error())
	}
	if mp, err := magick.Find(); err != nil {
		issues = append(issues, "magickNotFound: "+err.Error())
	} else if !magick.HasHEIC(mp) {
		issues = append(issues, "magickNoHEIC: "+mp)
	}
	return issues
}

// ListDir возвращает отсортированные пути поддерживаемых файлов папки,
// в которой лежит path — для синхронной навигации на фронтенде.
func (a *App) ListDir(path string) ([]string, error) {
	dir := filepath.Dir(path)
	if fi, err := os.Stat(path); err == nil && fi.IsDir() {
		dir = path // drop папки листит саму папку, а не её родителя
	}
	items, err := gallery.List(dir)
	if err != nil {
		return nil, &appError{Code: "dirListFailed", Detail: err.Error()}
	}
	paths := make([]string, 0, len(items))
	for _, it := range items {
		paths = append(paths, it.Path)
	}
	return paths, nil
}

// IsDir сообщает, является ли путь папкой (для корректного drop папки/файла).
func (a *App) IsDir(path string) bool {
	fi, err := os.Stat(path)
	return err == nil && fi.IsDir()
}

// GetFileStamp возвращает отпечаток файла (mtime в нс + размер) для инвалидации
// фронтенд-кэша изображений при изменении файла на диске.
func (a *App) GetFileStamp(path string) (string, error) {
	fi, err := os.Stat(path)
	if err != nil || fi.IsDir() {
		return "", &appError{Code: "fileNotFound", Detail: path}
	}
	return fileStamp(fi), nil
}

// ensureConverted — single-flight конвертация с ограниченным параллелизмом:
// параллельные запросы одного файла ждут одну конвертацию, foreground-приоритет
// и фоновая запись через временный файл (temp → rename).
func normalizeRotation(deg int) int {
	deg %= 360
	if deg < 0 {
		deg += 360
	}
	switch deg {
	case 90, 180, 270:
		return deg
	default:
		return 0
	}
}

func mediaStoreKey(path string, frame, rotation int) string {
	if frame < 0 {
		frame = 0
	}
	key := path
	if frame > 0 {
		key = fmt.Sprintf("%s#frame=%d", key, frame)
	}
	if rot := normalizeRotation(rotation); rot != 0 {
		key = fmt.Sprintf("%s#rot=%d", key, rot)
	}
	return key
}

func (a *App) ensureConverted(path string, fi os.FileInfo, background bool, frame, rotation int) (string, error) {
	storeKey := mediaStoreKey(path, frame, rotation)
	for {
		if out, hit, err := a.store.Get(storeKey, fi.ModTime(), fi.Size()); err == nil && hit {
			return out, nil
		}
		a.mu.Lock()
		if call, busy := a.inflight[storeKey]; busy {
			a.mu.Unlock()
			<-call.done
			if call.err == nil {
				if call.out != "" {
					return call.out, nil
				}
				continue
			}
			if !background && errors.Is(call.err, errPrefetchCanceled) {
				continue // фоновый лидер отменён — foreground повторяет с приоритетом
			}
			return "", call.err
		}
		call := &convertCall{done: make(chan struct{})}
		a.inflight[storeKey] = call
		a.mu.Unlock()

		out, err := a.runConversion(path, storeKey, fi, background, frame, rotation)
		a.mu.Lock()
		call.out, call.err = out, err
		delete(a.inflight, storeKey)
		a.mu.Unlock()
		close(call.done)
		return out, err
	}
}

func (a *App) runConversion(path, storeKey string, fi os.FileInfo, background bool, frame, rotation int) (string, error) {
	ctx := context.Background()
	if background {
		if !a.gate.acquireBG() {
			return "", errPrefetchCanceled
		}
		bgCtx, cancel := context.WithCancel(context.Background())
		ctx = bgCtx
		a.gate.setBGCancel(cancel)
		defer func() {
			a.gate.clearBGCancel()
			cancel()
			a.gate.releaseBG()
		}()
	} else {
		a.gate.acquireFG()
		defer a.gate.releaseFG()
	}
	// Пока ждали слот, файл мог сконвертировать другой запрос/экземпляр.
	if out, hit, err := a.store.Get(storeKey, fi.ModTime(), fi.Size()); err == nil && hit {
		return out, nil
	}

	mp, err := magick.Find()
	if err != nil {
		return "", err
	}
	out := filepath.Join(a.store.Dir(), cacheNameKey(storeKey, fi)+".jpg")
	f, err := os.CreateTemp(a.store.Dir(), "conv-*.jpg")
	if err != nil {
		return "", &appError{Code: "cacheFailed", Detail: err.Error()}
	}
	tmp := f.Name()
	_ = f.Close()
	if err := magick.ConvertFrameContext(ctx, mp, path, tmp, a.jpegQuality(), frame, rotation); err != nil {
		_ = os.Remove(tmp)
		if errors.Is(err, magick.ErrCanceled) {
			return "", errPrefetchCanceled
		}
		a.logError("convert "+path, err)
		return "", err
	}
	if err := os.Rename(tmp, out); err != nil {
		_ = os.Remove(tmp)
		return "", &appError{Code: "cacheFailed", Detail: err.Error()}
	}
	if err := a.store.Put(storeKey, out, fi.ModTime(), fi.Size()); err != nil {
		_ = os.Remove(out)
		return "", &appError{Code: "cacheFailed", Detail: err.Error()}
	}
	a.trimCache(out)
	return out, nil
}

// trimCache применяет лимит cache.max_mb сразу после пополнения кэша.
// protect — файл, который сейчас отдаётся/будет отдан фронтенду и не должен быть удалён.
func (a *App) trimCache(protect ...string) {
	if a.store == nil {
		return
	}
	v, ok, err := a.store.GetSetting("cache.max_mb")
	if err != nil || !ok {
		return
	}
	mb, err := strconv.Atoi(v)
	if err != nil || mb <= 0 {
		return
	}
	a.trimMu.Lock()
	defer a.trimMu.Unlock()
	_, _ = a.store.TrimToBytes(int64(mb)<<20, protect...)
}

func cacheName(path string, fi os.FileInfo) string {
	return cacheNameKey(path, fi)
}

func cacheNameKey(key string, fi os.FileInfo) string {
	h := sha256.Sum256(fmt.Appendf(nil, "%s|%d|%d", key, fi.ModTime().UnixNano(), fi.Size()))
	return hex.EncodeToString(h[:16])
}

func (a *App) jpegQuality() int {
	if a.store != nil {
		if v, ok, err := a.store.GetSetting("jpeg.quality"); err == nil && ok {
			if n, err := strconv.Atoi(v); err == nil && n > 0 && n <= 100 {
				return n
			}
		}
	}
	return 80
}
