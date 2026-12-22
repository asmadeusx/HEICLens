package main

import (
	"context"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"heiclens/internal/cache"
	"heiclens/internal/gallery"
	"heiclens/internal/magick"
	"heiclens/internal/version"
)

// appError — код ошибки для i18n на фронтенде (message = "code: detail").
type appError struct {
	Code   string
	Detail string
}

func (e *appError) Error() string { return e.Code + ": " + e.Detail }

type App struct {
	ctx      context.Context
	store    *cache.Store
	startErr error
}

func NewApp(baseDir string) *App {
	a := &App{}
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

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	if a.store != nil {
		_, _ = a.store.Purge(7 * 24 * time.Hour) // автоочистка кэша старше недели
	}
}

func (a *App) shutdown(ctx context.Context) {
	if a.store != nil {
		_ = a.store.Close()
	}
}

type VersionInfo struct {
	Version string `json:"version"`
	Commit  string `json:"commit"`
	Date    string `json:"date"`
}

func (a *App) GetVersion() VersionInfo {
	return VersionInfo{Version: version.Version, Commit: version.Commit, Date: version.Date}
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

// isNewer — минимальный semver-сравнитель только для X.Y.Z.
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
	ImageURL string `json:"imageUrl"`
	Name     string `json:"name"`
	Prev     string `json:"prev"`
	Next     string `json:"next"`
	Index    int    `json:"index"`
	Total    int    `json:"total"`
}

// OpenHEIC конвертирует файл (или берёт из кэша) и возвращает картинку + соседей для навигации.
func (a *App) OpenHEIC(path string) (*OpenResult, error) {
	if a.startErr != nil {
		return nil, &appError{Code: "cacheFailed", Detail: a.startErr.Error()}
	}
	fi, err := os.Stat(path)
	if err != nil || fi.IsDir() {
		return nil, &appError{Code: "fileNotFound", Detail: path}
	}

	out, hit, err := a.store.Get(path, fi.ModTime(), fi.Size())
	if err != nil {
		return nil, &appError{Code: "cacheFailed", Detail: err.Error()}
	}
	if !hit {
		mp, err := magick.Find()
		if err != nil {
			return nil, err
		}
		out = filepath.Join(a.store.Dir(), cacheName(path, fi)+".jpg")
		if err := magick.Convert(mp, path, out); err != nil {
			return nil, err
		}
		if err := a.store.Put(path, out, fi.ModTime(), fi.Size()); err != nil {
			return nil, &appError{Code: "cacheFailed", Detail: err.Error()}
		}
	}

	res := &OpenResult{ImageURL: "/cache/" + filepath.Base(out), Name: fi.Name(), Index: -1}
	if items, err := gallery.List(filepath.Dir(path)); err == nil {
		res.Prev, res.Next, res.Index, res.Total = gallery.Nav(items, path)
	}
	return res, nil
}

func cacheName(path string, fi os.FileInfo) string {
	h := sha1.Sum(fmt.Appendf(nil, "%s|%d|%d", path, fi.ModTime().Unix(), fi.Size()))
	return hex.EncodeToString(h[:8])
}

// cacheHandler отдаёт сконвертированные файлы WebView по пути /cache/*.
type cacheHandler struct{ dir string }

func (h cacheHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimPrefix(r.URL.Path, "/cache/")
	if name == "" || filepath.Base(name) != name { // защита от path traversal
		http.NotFound(w, r)
		return
	}
	p := filepath.Join(h.dir, name)
	if fi, err := os.Stat(p); err != nil || fi.IsDir() {
		http.NotFound(w, r)
		return
	}
	http.ServeFile(w, r, p)
}

// CacheHandler — fallback-handler для assetserver; nil, если кэш недоступен.
func (a *App) CacheHandler() http.Handler {
	if a.store == nil {
		return nil
	}
	return cacheHandler{dir: a.store.Dir()}
}
