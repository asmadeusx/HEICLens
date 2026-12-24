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

// FindLiveVideo ищет соседний MOV для Live Photo (IMG_1234.HEIC → IMG_1234.MOV).
func FindLiveVideo(heicPath string) (string, bool) {
	base := strings.TrimSuffix(heicPath, filepath.Ext(heicPath))
	for _, ext := range []string{".mov", ".MOV", ".mp4", ".MP4"} {
		candidate := base + ext
		if fi, err := os.Stat(candidate); err == nil && !fi.IsDir() && fi.Size() > 0 {
			return candidate, true
		}
	}
	return "", false
}
