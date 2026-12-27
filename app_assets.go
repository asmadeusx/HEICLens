package main

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// cacheAssetName — только детерминированные имена файлов кэша (32 hex + суффикс).
var cacheAssetName = regexp.MustCompile(`^[0-9a-f]{32}(?:_thumb|_preview)?\.jpg$`)

// serveAsset отдаёт сконвертированные JPG/миниатюры по URL /__img/<name>.jpg
// из каталога кэша. Доступ ограничен строгим шаблоном имени файла.
func (a *App) serveAsset(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	if a.store == nil {
		http.Error(w, "cache unavailable", http.StatusServiceUnavailable)
		return
	}
	name := strings.TrimPrefix(r.URL.Path, "/__img/")
	if name == r.URL.Path || !cacheAssetName.MatchString(name) {
		http.NotFound(w, r)
		return
	}
	f, err := os.Open(filepath.Join(a.store.Dir(), name))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	fi, err := f.Stat()
	if err != nil || fi.IsDir() || fi.Size() == 0 {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	// Имя файла — хеш пути+mtime+size (+frame/rot), у полного JPG в URL есть ?q=качество,
	// поэтому содержимое по URL неизменно и его можно кэшировать надолго.
	w.Header().Set("ETag", fmt.Sprintf(`"%x-%x"`, fi.ModTime().UnixNano(), fi.Size()))
	w.Header().Set("Cache-Control", "private, max-age=31536000, immutable")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, name, fi.ModTime(), f)
}
