// Package gallery — список поддерживаемых файлов в каталоге и циклическая навигация.
package gallery

import (
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// Форматы, которые декодирует наш magick.
var supported = map[string]struct{}{
	".heic": {},
	".heif": {},
	".avif": {},
	".webp": {},
}

type Item struct {
	Path    string
	Name    string
	Size    int64
	ModTime time.Time
}

// List возвращает поддерживаемые файлы каталога, отсортированные по имени (без учёта регистра).
func List(dir string) ([]Item, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	items := make([]Item, 0, len(entries))
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		if _, ok := supported[strings.ToLower(filepath.Ext(e.Name()))]; !ok {
			continue
		}
		fi, err := e.Info()
		if err != nil {
			continue
		}
		items = append(items, Item{
			Path:    filepath.Join(dir, e.Name()),
			Name:    e.Name(),
			Size:    fi.Size(),
			ModTime: fi.ModTime(),
		})
	}
	sort.Slice(items, func(i, j int) bool {
		return strings.ToLower(items[i].Name) < strings.ToLower(items[j].Name)
	})
	return items, nil
}

// Nav возвращает соседей текущего файла по кругу (wrap-around) и его позицию.
// Если current не найден: idx = -1, prev/next пустые.
func Nav(items []Item, current string) (prev, next string, idx, total int) {
	total = len(items)
	for i, it := range items {
		if samePath(it.Path, current) {
			idx = i
			prev = items[(i-1+total)%total].Path
			next = items[(i+1)%total].Path
			return
		}
	}
	return "", "", -1, total
}

func samePath(a, b string) bool {
	aa, err1 := filepath.Abs(a)
	bb, err2 := filepath.Abs(b)
	if err1 != nil || err2 != nil {
		return a == b
	}
	return strings.EqualFold(aa, bb) // Windows: пути case-insensitive
}

// FindLiveVideo ищет соседний MOV/MP4 для Live Photo (IMG_1234.HEIC → IMG_1234.MOV).
// Регистр расширения не важен, пустые файлы игнорируются, MOV предпочтительнее MP4.
func FindLiveVideo(heicPath string) (string, bool) {
	dir := filepath.Dir(heicPath)
	stem := strings.ToLower(strings.TrimSuffix(filepath.Base(heicPath), filepath.Ext(heicPath)))
	entries, err := os.ReadDir(dir)
	if err != nil {
		return "", false
	}
	var mov, mp4 string
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		name := e.Name()
		nameExt := strings.ToLower(filepath.Ext(name))
		if nameExt != ".mov" && nameExt != ".mp4" {
			continue
		}
		if strings.ToLower(strings.TrimSuffix(name, filepath.Ext(name))) != stem {
			continue
		}
		fi, err := e.Info()
		if err != nil || fi.IsDir() || fi.Size() == 0 {
			continue
		}
		full := filepath.Join(dir, name)
		if nameExt == ".mov" && mov == "" {
			mov = full
		} else if nameExt == ".mp4" && mp4 == "" {
			mp4 = full
		}
	}
	if mov != "" {
		return mov, true
	}
	if mp4 != "" {
		return mp4, true
	}
	return "", false
}
