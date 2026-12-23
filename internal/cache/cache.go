// Package cache — SQLite-кэш сконвертированных изображений (modernc.org/sqlite, без CGO).
package cache

import (
	"database/sql"
	"os"
	"path/filepath"
	"time"

	_ "modernc.org/sqlite"
)

var schema = []string{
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
	for _, stmt := range schema {
		if _, err := db.Exec(stmt); err != nil {
			db.Close()
			return nil, err
		}
	}
	return &Store{db: db, dir: dir}, nil
}

// Dir — каталог для сконвертированных файлов.
func (s *Store) Dir() string { return s.dir }

// Get возвращает путь к конвертации, если она в кэше и жива на диске.
func (s *Store) Get(src string, mtime time.Time, size int64) (string, bool, error) {
	var out string
	err := s.db.QueryRow(
		`SELECT out_path FROM cache WHERE src_path=? AND src_mtime=? AND src_size=?`,
		src, mtime.Unix(), size,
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
	_, _ = s.db.Exec(`UPDATE cache SET last_used_at=? WHERE out_path=?`, time.Now().Unix(), out)
	return out, true, nil
}

// Put фиксирует успешную конвертацию.
func (s *Store) Put(src, out string, mtime time.Time, size int64) error {
	now := time.Now().Unix()
	_, err := s.db.Exec(
		`INSERT INTO cache (src_path, src_mtime, src_size, out_path, created_at, last_used_at)
		 VALUES (?, ?, ?, ?, ?, ?)
		 ON CONFLICT (src_path, src_mtime, src_size)
		 DO UPDATE SET out_path=excluded.out_path, created_at=excluded.created_at, last_used_at=excluded.last_used_at`,
		src, mtime.Unix(), size, out, now, now,
	)
	return err
}

// Purge удаляет записи, не затронутые дольше olderThan, вместе с их файлами.
// Отрицательная длительность (например -time.Hour) чистит всё — используется в тестах.
func (s *Store) Purge(olderThan time.Duration) (int, error) {
	cutoff := time.Now().Add(-olderThan).Unix()
	rows, err := s.db.Query(`SELECT out_path FROM cache WHERE last_used_at < ?`, cutoff)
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
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, err
	}

	for _, p := range files {
		_ = os.Remove(p)
	}
	res, err := s.db.Exec(`DELETE FROM cache WHERE last_used_at < ?`, cutoff)
	if err != nil {
		return 0, err
	}
	n, _ := res.RowsAffected()
	return int(n), nil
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

// PurgeAll удаляет все записи кэша и их файлы.
func (s *Store) PurgeAll() (int, error) {
	rows, err := s.db.Query(`SELECT id, out_path FROM cache`)
	if err != nil {
		return 0, err
	}
	defer rows.Close()
	type row struct {
		id   int64
		path string
	}
	var rs []row
	for rows.Next() {
		var r row
		if err := rows.Scan(&r.id, &r.path); err != nil {
			return 0, err
		}
		rs = append(rs, r)
	}
	if err := rows.Err(); err != nil {
		return 0, err
	}
	deleted := 0
	for _, r := range rs {
		_ = os.Remove(r.path)
		if _, err := s.db.Exec(`DELETE FROM cache WHERE id = ?`, r.id); err != nil {
			return deleted, err
		}
		deleted++
	}
	return deleted, nil
}

// TrimToBytes удаляет наименее использованные записи, пока суммарный размер
// файлов кэша не станет <= limit. limit <= 0 — не ограничивать.
func (s *Store) TrimToBytes(limit int64) (int, error) {
	if limit <= 0 {
		return 0, nil
	}
	rows, err := s.db.Query(`SELECT id, out_path FROM cache ORDER BY last_used_at DESC, id DESC`)
	if err != nil {
		return 0, err
	}
	defer rows.Close()
	type row struct {
		id   int64
		path string
	}
	var keep []row
	var total int64
	for rows.Next() {
		var r row
		if err := rows.Scan(&r.id, &r.path); err != nil {
			return 0, err
		}
		fi, err := os.Stat(r.path)
		if err != nil {
			_ = os.Remove(r.path)
			_, _ = s.db.Exec(`DELETE FROM cache WHERE id = ?`, r.id)
			continue
		}
		total += fi.Size()
		keep = append(keep, r)
	}
	if err := rows.Err(); err != nil {
		return 0, err
	}
	deleted := 0
	for total > limit && len(keep) > 0 {
		r := keep[len(keep)-1] // наименее свежий (сортировка DESC)
		keep = keep[:len(keep)-1]
		if fi, err := os.Stat(r.path); err == nil {
			total -= fi.Size()
		}
		_ = os.Remove(r.path)
		if _, err := s.db.Exec(`DELETE FROM cache WHERE id = ?`, r.id); err != nil {
			return deleted, err
		}
		deleted++
	}
	return deleted, nil
}
