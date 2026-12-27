// Package cache — SQLite-кэш сконвертированных изображений (modernc.org/sqlite, без CGO).
package cache

import (
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	_ "modernc.org/sqlite"
)

// migrations[i] переводит схему с версии i на i+1 (PRAGMA user_version).
var migrations = [][]string{
	{
		`CREATE TABLE IF NOT EXISTS cache (
	id           INTEGER PRIMARY KEY AUTOINCREMENT,
	src_path     TEXT    NOT NULL,
	src_mtime    INTEGER NOT NULL,
	src_size     INTEGER NOT NULL,
	out_path     TEXT    NOT NULL,
	created_at   INTEGER NOT NULL,
	last_used_at INTEGER NOT NULL,
	UNIQUE (src_path, src_mtime, src_size)
);`,
		`CREATE TABLE IF NOT EXISTS settings (
	key   TEXT PRIMARY KEY,
	value TEXT NOT NULL
);`,
		`CREATE TABLE IF NOT EXISTS thumbs (
	path         TEXT PRIMARY KEY,
	size         INTEGER NOT NULL,
	created_at   INTEGER NOT NULL,
	last_used_at INTEGER NOT NULL
);`,
		`CREATE INDEX IF NOT EXISTS idx_cache_last_used ON cache(last_used_at);`,
		`CREATE INDEX IF NOT EXISTS idx_thumbs_last_used ON thumbs(last_used_at);`,
	},
}

func migrate(db *sql.DB) error {
	var v int
	if err := db.QueryRow(`PRAGMA user_version`).Scan(&v); err != nil {
		return err
	}
	for i := v; i < len(migrations); i++ {
		tx, err := db.Begin()
		if err != nil {
			return err
		}
		for _, stmt := range migrations[i] {
			if _, err := tx.Exec(stmt); err != nil {
				_ = tx.Rollback()
				return err
			}
		}
		if _, err := tx.Exec(fmt.Sprintf(`PRAGMA user_version = %d`, i+1)); err != nil {
			_ = tx.Rollback()
			return err
		}
		if err := tx.Commit(); err != nil {
			return err
		}
	}
	return nil
}

type Store struct {
	db  *sql.DB
	dir string
}

// Open открывает (и создаёт) базу кэша в baseDir/.cache.
func Open(baseDir string) (*Store, error) {
	dir := filepath.Join(baseDir, ".cache")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", filepath.Join(dir, "heiclens.db"))
	if err != nil {
		return nil, err
	}
	// WAL + busy_timeout: параллельные чтения (лента/prefetch) и записи не
	// блокируют друг друга. SetMaxOpenConns(1) УБРАН — он превращал паттерн
	// "SELECT-цикл с EXEC внутри" (Purge на старте) в вечный дедлок пула:
	// единственный конн держался SELECT'ом, EXEC ждал его вечно, и после
	// этого любой store.* висел навсегда (отсюда мёртвые GetImage/Settings/
	// OpenFileDialog/beforeClose). busy_timeout решает SQLITE_BUSY без этого.
	if _, err := db.Exec(`PRAGMA journal_mode=WAL`); err != nil {
		db.Close()
		return nil, err
	}
	if _, err := db.Exec(`PRAGMA busy_timeout=5000`); err != nil {
		db.Close()
		return nil, err
	}
	if err := migrate(db); err != nil {
		db.Close()
		return nil, err
	}
	s := &Store{db: db, dir: dir}
	s.cleanup()
	return s, nil
}

// cleanup подбирает старые миниатюры в учёт, убирает протухшие temp-файлы,
// осиротевшие JPG и записи о пропавших файлах. Ошибки best-effort.
func (s *Store) cleanup() {
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return
	}
	cached := map[string]struct{}{}
	if rows, err := s.db.Query(`SELECT out_path FROM cache`); err == nil {
		for rows.Next() {
			var p string
			if rows.Scan(&p) == nil {
				cached[p] = struct{}{}
			}
		}
		rows.Close()
	}
	if rows, err := s.db.Query(`SELECT path FROM thumbs`); err == nil {
		for rows.Next() {
			var p string
			if rows.Scan(&p) == nil {
				cached[p] = struct{}{}
			}
		}
		rows.Close()
	}
	now := time.Now()
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		name := e.Name()
		full := filepath.Join(s.dir, name)
		if name == "heiclens.db" || strings.HasPrefix(name, "heiclens.db-") {
			continue
		}
		fi, err := e.Info()
		if err != nil {
			continue
		}
		// temp-файлы конвертации/миниатюр/превью
		if strings.HasPrefix(name, "conv-") || strings.HasPrefix(name, "thumb-") || strings.HasPrefix(name, "prev-") {
			if now.Sub(fi.ModTime()) > time.Hour {
				_ = os.Remove(full)
			}
			continue
		}
		// legacy-имена кэша (16 hex, до SHA-256) больше не используются
		if isLegacyCacheAsset(name) {
			_ = os.Remove(full)
			continue
		}
		lower := strings.ToLower(name)
		if strings.HasSuffix(lower, "_thumb.jpg") || strings.HasSuffix(lower, "_preview.jpg") {
			// миниатюры/превью вне таблицы учёта — берём на учёт
			_, _ = s.db.Exec(
				`INSERT OR IGNORE INTO thumbs (path, size, created_at, last_used_at) VALUES (?,?,?,?)`,
				full, fi.Size(), fi.ModTime().UnixNano(), fi.ModTime().UnixNano(),
			)
			continue
		}
		if strings.HasSuffix(strings.ToLower(name), ".jpg") {
			if _, ok := cached[full]; !ok && now.Sub(fi.ModTime()) > time.Hour {
				_ = os.Remove(full)
			}
		}
	}
	// Записи о пропавших файлах чистим сразу (курсоры закрываются до DELETE).
	var deadCache []int64
	if rows, err := s.db.Query(`SELECT id, out_path FROM cache`); err == nil {
		for rows.Next() {
			var id int64
			var p string
			if rows.Scan(&id, &p) == nil && !fileExists(p) {
				deadCache = append(deadCache, id)
			}
		}
		rows.Close()
		for _, id := range deadCache {
			_, _ = s.db.Exec(`DELETE FROM cache WHERE id=?`, id)
		}
	}
	var deadThumbs []string
	if rows, err := s.db.Query(`SELECT path FROM thumbs`); err == nil {
		for rows.Next() {
			var p string
			if rows.Scan(&p) == nil && !fileExists(p) {
				deadThumbs = append(deadThumbs, p)
			}
		}
		rows.Close()
		for _, p := range deadThumbs {
			_, _ = s.db.Exec(`DELETE FROM thumbs WHERE path=?`, p)
		}
	}
}

func isLegacyCacheAsset(name string) bool {
	lower := strings.ToLower(name)
	if !strings.HasSuffix(lower, ".jpg") {
		return false
	}
	base := strings.TrimSuffix(lower, ".jpg")
	base = strings.TrimSuffix(base, "_thumb")
	base = strings.TrimSuffix(base, "_preview")
	if len(base) != 16 {
		return false
	}
	for _, c := range base {
		if (c < '0' || c > '9') && (c < 'a' || c > 'f') {
			return false
		}
	}
	return true
}

// RegisterThumb регистрирует/обновляет миниатюру в учёте размера и LRU.
func (s *Store) RegisterThumb(path string) error {
	fi, err := os.Stat(path)
	if err != nil || fi.IsDir() {
		return nil
	}
	now := time.Now().UnixNano()
	_, err = s.db.Exec(
		`INSERT INTO thumbs (path, size, created_at, last_used_at) VALUES (?, ?, ?, ?)
		 ON CONFLICT (path) DO UPDATE SET size=excluded.size, last_used_at=excluded.last_used_at`,
		path, fi.Size(), now, now,
	)
	return err
}

// Dir — каталог для сконвертированных файлов.
func (s *Store) Dir() string { return s.dir }

// Get возвращает путь к конвертации, если она в кэше и жива на диске.
func (s *Store) Get(src string, mtime time.Time, size int64) (string, bool, error) {
	var out string
	err := s.db.QueryRow(
		`SELECT out_path FROM cache WHERE src_path=? AND src_mtime=? AND src_size=?`,
		src, mtime.UnixNano(), size,
	).Scan(&out)
	if err == sql.ErrNoRows {
		return "", false, nil
	}
	if err != nil {
		return "", false, err
	}
	if !fileExists(out) {
		_, _ = s.db.Exec(`DELETE FROM cache WHERE out_path=?`, out)
		return "", false, nil
	}
	_, _ = s.db.Exec(`UPDATE cache SET last_used_at=? WHERE out_path=?`, time.Now().UnixNano(), out)
	return out, true, nil
}

// Put фиксирует успешную конвертацию.
func (s *Store) Put(src, out string, mtime time.Time, size int64) error {
	now := time.Now().UnixNano()
	_, err := s.db.Exec(
		`INSERT INTO cache (src_path, src_mtime, src_size, out_path, created_at, last_used_at)
		 VALUES (?, ?, ?, ?, ?, ?)
		 ON CONFLICT (src_path, src_mtime, src_size)
		 DO UPDATE SET out_path=excluded.out_path, created_at=excluded.created_at, last_used_at=excluded.last_used_at`,
		src, mtime.UnixNano(), size, out, now, now,
	)
	return err
}

// Purge удаляет записи (JPG и миниатюры), не затронутые дольше olderThan,
// вместе с их файлами. Отрицательная длительность (например -time.Hour) чистит всё.
func (s *Store) Purge(olderThan time.Duration) (int, error) {
	cutoff := time.Now().Add(-olderThan).UnixNano()
	var files []string
	rows, err := s.db.Query(`SELECT out_path FROM cache WHERE last_used_at < ?`, cutoff)
	if err != nil {
		return 0, err
	}
	for rows.Next() {
		var p string
		if err := rows.Scan(&p); err != nil {
			rows.Close()
			return 0, err
		}
		files = append(files, p)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return 0, err
	}
	rows.Close()

	trows, err := s.db.Query(`SELECT path FROM thumbs WHERE last_used_at < ?`, cutoff)
	if err != nil {
		return 0, err
	}
	for trows.Next() {
		var p string
		if err := trows.Scan(&p); err != nil {
			trows.Close()
			return 0, err
		}
		files = append(files, p)
	}
	if err := trows.Err(); err != nil {
		trows.Close()
		return 0, err
	}
	trows.Close()

	removeFilesParallel(files)
	res, err := s.db.Exec(`DELETE FROM cache WHERE last_used_at < ?`, cutoff)
	if err != nil {
		return 0, err
	}
	n, _ := res.RowsAffected()
	tres, err := s.db.Exec(`DELETE FROM thumbs WHERE last_used_at < ?`, cutoff)
	if err != nil {
		return int(n), err
	}
	tn, _ := tres.RowsAffected()
	return int(n) + int(tn), nil
}

func (s *Store) Close() error { return s.db.Close() }

func fileExists(p string) bool {
	fi, err := os.Stat(p)
	return err == nil && !fi.IsDir()
}

// SetSetting сохраняет настройку (upsert).
func (s *Store) SetSetting(key, value string) error {
	_, err := s.db.Exec(
		`INSERT INTO settings (key, value) VALUES (?, ?)
		 ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
		key, value,
	)
	return err
}

// GetSetting возвращает настройку; ok=false, если ключа нет.
func (s *Store) GetSetting(key string) (string, bool, error) {
	var v string
	err := s.db.QueryRow(`SELECT value FROM settings WHERE key = ?`, key).Scan(&v)
	if err == sql.ErrNoRows {
		return "", false, nil
	}
	if err != nil {
		return "", false, err
	}
	return v, true, nil
}

// All возвращает все настройки (для диалога).
func (s *Store) All() (map[string]string, error) {
	rows, err := s.db.Query(`SELECT key, value FROM settings`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	m := map[string]string{}
	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err != nil {
			return nil, err
		}
		m[k] = v
	}
	return m, rows.Err()
}

// PurgeAll удаляет все сконвертированные JPG и их записи.
// Миниатюры переживают очистку (лента мгновенна со второй сессии), но остаются
// под контролем TTL и лимита размера в TrimToBytes/Purge.
func (s *Store) PurgeAll() (int, error) {
	rows, err := s.db.Query(`SELECT out_path FROM cache`)
	if err != nil {
		return 0, err
	}
	var files []string
	for rows.Next() {
		var p string
		if err := rows.Scan(&p); err != nil {
			rows.Close()
			return 0, err
		}
		files = append(files, p)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return 0, err
	}
	rows.Close()

	removeFilesParallel(files)
	res, err := s.db.Exec(`DELETE FROM cache`)
	if err != nil {
		return 0, err
	}
	n, _ := res.RowsAffected()
	return int(n), nil
}

// removeFilesParallel удаляет файлы небольшим пулом воркеров, чтобы закрытие
// окна с большим кэшем не перебирало файлы последовательно.
func removeFilesParallel(files []string) {
	if len(files) == 0 {
		return
	}
	workers := 8
	if len(files) < workers {
		workers = len(files)
	}
	jobs := make(chan string)
	var wg sync.WaitGroup
	wg.Add(workers)
	for i := 0; i < workers; i++ {
		go func() {
			defer wg.Done()
			for p := range jobs {
				_ = os.Remove(p)
			}
		}()
	}
	for _, p := range files {
		jobs <- p
	}
	close(jobs)
	wg.Wait()
}

// TrimToBytes удаляет наименее использованные JPG и миниатюры, пока суммарный
// размер файлов кэша не станет <= limit. Если protect не задан, новейшая запись
// сохраняется всегда (даже если она одна превышает лимит); protect позволяет
// не удалить файл, который прямо сейчас отдаётся фронтенду. limit <= 0 — без лимита.
func (s *Store) TrimToBytes(limit int64, protect ...string) (int, error) {
	if limit <= 0 {
		return 0, nil
	}
	type item struct {
		kind     string // "jpg" | "thumb"
		id       int64
		path     string
		size     int64
		lastUsed int64
	}
	var items []item
	deleted := 0

	rows, err := s.db.Query(`SELECT id, out_path, last_used_at FROM cache`)
	if err != nil {
		return 0, err
	}
	var cacheRows []item
	for rows.Next() {
		var it item
		it.kind = "jpg"
		if err := rows.Scan(&it.id, &it.path, &it.lastUsed); err != nil {
			rows.Close()
			return 0, err
		}
		cacheRows = append(cacheRows, it)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return 0, err
	}
	rows.Close()

	trows, err := s.db.Query(`SELECT path, last_used_at FROM thumbs`)
	if err != nil {
		return 0, err
	}
	var thumbRows []item
	for trows.Next() {
		var it item
		it.kind = "thumb"
		if err := trows.Scan(&it.path, &it.lastUsed); err != nil {
			trows.Close()
			return 0, err
		}
		thumbRows = append(thumbRows, it)
	}
	if err := trows.Err(); err != nil {
		trows.Close()
		return 0, err
	}
	trows.Close()

	// Курсоры закрыты — можно безопасно удалять записи.
	for _, it := range append(cacheRows, thumbRows...) {
		fi, err := os.Stat(it.path)
		if err != nil || fi.IsDir() || fi.Size() == 0 {
			_ = os.Remove(it.path)
			if it.kind == "jpg" {
				_, _ = s.db.Exec(`DELETE FROM cache WHERE id = ?`, it.id)
			} else {
				_, _ = s.db.Exec(`DELETE FROM thumbs WHERE path = ?`, it.path)
			}
			deleted++
			continue
		}
		it.size = fi.Size()
		items = append(items, it)
	}
	var total int64
	for _, it := range items {
		total += it.size
	}
	sort.SliceStable(items, func(i, j int) bool {
		if items[i].lastUsed != items[j].lastUsed {
			return items[i].lastUsed < items[j].lastUsed
		}
		return items[i].path < items[j].path
	})
	protected := make(map[string]struct{}, len(protect)+1)
	for _, p := range protect {
		if p != "" {
			protected[p] = struct{}{}
		}
	}
	if len(protected) == 0 && len(items) > 0 {
		protected[items[len(items)-1].path] = struct{}{}
	}
	for total > limit {
		idx := -1
		for i, it := range items {
			if _, ok := protected[it.path]; ok {
				continue
			}
			idx = i
			break
		}
		if idx < 0 {
			break // остались только защищённые файлы
		}
		it := items[idx]
		items = append(items[:idx], items[idx+1:]...)
		total -= it.size
		_ = os.Remove(it.path)
		if it.kind == "jpg" {
			if _, err := s.db.Exec(`DELETE FROM cache WHERE id = ?`, it.id); err != nil {
				return deleted, err
			}
		} else {
			if _, err := s.db.Exec(`DELETE FROM thumbs WHERE path = ?`, it.path); err != nil {
				return deleted, err
			}
		}
		deleted++
	}
	return deleted, nil
}
