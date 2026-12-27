package cache

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func write(t *testing.T, dir, name, content string) (string, time.Time, int64) {
	t.Helper()
	p := filepath.Join(dir, name)
	if err := os.WriteFile(p, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	fi, err := os.Stat(p)
	if err != nil {
		t.Fatal(err)
	}
	return p, fi.ModTime(), fi.Size()
}

func TestPutGetRoundtrip(t *testing.T) {
	base := t.TempDir()
	s, err := Open(base)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()

	src, mt, size := write(t, base, "a.heic", "heic-bytes")
	out := filepath.Join(s.Dir(), "a.jpg")
	if err := os.WriteFile(out, []byte("jpg"), 0o644); err != nil {
		t.Fatal(err)
	}

	if _, ok, _ := s.Get(src, mt, size); ok {
		t.Fatal("кэш должен быть пуст")
	}
	if err := s.Put(src, out, mt, size); err != nil {
		t.Fatal(err)
	}
	got, ok, err := s.Get(src, mt, size)
	if err != nil || !ok || got != out {
		t.Fatalf("ожидали hit: got=%q ok=%v err=%v", got, ok, err)
	}
}

func TestMissOnMtimeChange(t *testing.T) {
	base := t.TempDir()
	s, _ := Open(base)
	defer s.Close()

	src, mt, size := write(t, base, "a.heic", "heic-bytes")
	out := filepath.Join(s.Dir(), "a.jpg")
	os.WriteFile(out, []byte("jpg"), 0o644)
	s.Put(src, out, mt, size)

	if _, ok, _ := s.Get(src, mt.Add(time.Second), size); ok {
		t.Fatal("изменённый файл не должен отдаваться из кэша")
	}
}

func TestGetDropsMissingFile(t *testing.T) {
	base := t.TempDir()
	s, _ := Open(base)
	defer s.Close()

	src, mt, size := write(t, base, "a.heic", "heic-bytes")
	out := filepath.Join(s.Dir(), "a.jpg")
	os.WriteFile(out, []byte("jpg"), 0o644)
	s.Put(src, out, mt, size)
	os.Remove(out)

	if _, ok, _ := s.Get(src, mt, size); ok {
		t.Fatal("удалённый файл не должен отдаваться из кэша")
	}
}

func TestPurge(t *testing.T) {
	base := t.TempDir()
	s, _ := Open(base)
	defer s.Close()

	src, mt, size := write(t, base, "a.heic", "heic-bytes")
	out := filepath.Join(s.Dir(), "a.jpg")
	os.WriteFile(out, []byte("jpg"), 0o644)
	s.Put(src, out, mt, size)

	n, err := s.Purge(-time.Hour) // отрицательный возраст = чистим всё
	if err != nil || n != 1 {
		t.Fatalf("purge: n=%d err=%v", n, err)
	}
	if _, err := os.Stat(out); !os.IsNotExist(err) {
		t.Fatal("файл конвертации должен быть удалён")
	}
}

func TestSettingsRoundtrip(t *testing.T) {
	s, err := Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()

	if _, ok, _ := s.GetSetting("win.w"); ok {
		t.Fatal("настроек ещё не должно быть")
	}
	if err := s.SetSetting("win.w", "1200"); err != nil {
		t.Fatal(err)
	}
	if err := s.SetSetting("win.w", "1280"); err != nil { // upsert, не дубль
		t.Fatal(err)
	}
	v, ok, err := s.GetSetting("win.w")
	if err != nil || !ok || v != "1280" {
		t.Fatalf("ожидали 1280: v=%q ok=%v err=%v", v, ok, err)
	}
}

func TestTrimToBytes(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()

	for i, size := range []int64{1000, 2000} {
		p := filepath.Join(dir, fmt.Sprintf("f%d.jpg", i))
		if err := os.WriteFile(p, make([]byte, size), 0o644); err != nil {
			t.Fatal(err)
		}
		// Разные mtime + id гарантируют детерминированный порядок при TrimToBytes.
		mtime := time.Now().Add(-time.Duration(2-i) * time.Second)
		if err := s.Put(fmt.Sprintf("src%d", i), p, mtime, size); err != nil {
			t.Fatal(err)
		}
	}
	// лимит меньше суммы (3000) — самая старая запись уйдёт
	n, err := s.TrimToBytes(2500)
	if err != nil {
		t.Fatal(err)
	}
	if n != 1 {
		t.Fatalf("ожидали 1 удаление, получили %d", n)
	}
	if _, err := os.Stat(filepath.Join(dir, "f0.jpg")); err == nil {
		t.Fatal("старый файл должен быть удалён")
	}
	if _, err := os.Stat(filepath.Join(dir, "f1.jpg")); err != nil {
		t.Fatal("свежий файл должен остаться")
	}
}

func TestSchemaVersionAndReopen(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	var v int
	if err := s.db.QueryRow(`PRAGMA user_version`).Scan(&v); err != nil || v != len(migrations) {
		t.Fatalf("user_version=%d err=%v want %d", v, err, len(migrations))
	}
	if err := s.SetSetting("k", "v"); err != nil {
		t.Fatal(err)
	}
	s.Close()

	s2, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer s2.Close()
	got, ok, err := s2.GetSetting("k")
	if err != nil || !ok || got != "v" {
		t.Fatalf("reopen: got=%q ok=%v err=%v", got, ok, err)
	}
	if err := s2.db.QueryRow(`PRAGMA user_version`).Scan(&v); err != nil || v != len(migrations) {
		t.Fatalf("reopen user_version=%d err=%v", v, err)
	}
}

func TestTrimIncludesThumbs(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()

	jpg := filepath.Join(s.Dir(), "a.jpg")
	thumb := filepath.Join(s.Dir(), "a_thumb.jpg")
	if err := os.WriteFile(jpg, make([]byte, 1000), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(thumb, make([]byte, 800), 0o644); err != nil {
		t.Fatal(err)
	}
	src, mt, size := write(t, dir, "a.heic", "heic")
	if err := s.Put(src, jpg, mt, size); err != nil {
		t.Fatal(err)
	}
	if err := s.RegisterThumb(thumb); err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.Exec(`UPDATE thumbs SET last_used_at = last_used_at - 1000000000 WHERE path = ?`, thumb); err != nil {
		t.Fatal(err)
	}
	n, err := s.TrimToBytes(1200)
	if err != nil || n != 1 {
		t.Fatalf("trim: n=%d err=%v", n, err)
	}
	if _, err := os.Stat(thumb); !os.IsNotExist(err) {
		t.Fatal("старая миниатюра должна быть удалена")
	}
	if _, err := os.Stat(jpg); err != nil {
		t.Fatal("свежий jpg должен остаться")
	}
}

func TestTrimToBytesProtectsPath(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()

	oldPath := filepath.Join(dir, "old.jpg")
	newPath := filepath.Join(dir, "new.jpg")
	if err := os.WriteFile(oldPath, make([]byte, 1000), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(newPath, make([]byte, 2000), 0o644); err != nil {
		t.Fatal(err)
	}
	oldTime := time.Now().Add(-time.Hour)
	if err := os.Chtimes(oldPath, oldTime, oldTime); err != nil {
		t.Fatal(err)
	}
	if err := s.Put("src-old", oldPath, oldTime, 1000); err != nil {
		t.Fatal(err)
	}
	if err := s.Put("src-new", newPath, time.Now(), 2000); err != nil {
		t.Fatal(err)
	}
	// protected старый файл должен остаться, даже если он самый старый.
	n, err := s.TrimToBytes(1500, oldPath)
	if err != nil || n != 1 {
		t.Fatalf("trim protect: n=%d err=%v", n, err)
	}
	if _, err := os.Stat(oldPath); err != nil {
		t.Fatal("protected file must survive trim")
	}
	if _, err := os.Stat(newPath); !os.IsNotExist(err) {
		t.Fatal("unprotected newest file should be evicted when limit demands")
	}
}

func TestCleanupRemovesLegacy16HexCache(t *testing.T) {
	dir := t.TempDir()
	cacheDir := filepath.Join(dir, ".cache")
	if err := os.MkdirAll(cacheDir, 0o755); err != nil {
		t.Fatal(err)
	}
	legacy := []string{
		"0123456789abcdef.jpg",
		"0123456789abcdef_thumb.jpg",
		"0123456789abcdef_preview.jpg",
	}
	fresh := "0123456789abcdef0123456789abcdef.jpg"
	for _, name := range append(append([]string{}, legacy...), fresh) {
		if err := os.WriteFile(filepath.Join(cacheDir, name), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	for _, name := range legacy {
		if _, err := os.Stat(filepath.Join(cacheDir, name)); !os.IsNotExist(err) {
			t.Fatalf("legacy asset must be removed: %s", name)
		}
	}
	if _, err := os.Stat(filepath.Join(cacheDir, fresh)); err != nil {
		t.Fatal("32-hex cache file must survive cleanup")
	}
}

func TestPurgeRemovesOldThumbs(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()

	jpg := filepath.Join(s.Dir(), "a.jpg")
	thumb := filepath.Join(s.Dir(), "a_thumb.jpg")
	if err := os.WriteFile(jpg, []byte("jpg"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(thumb, []byte("thumb"), 0o644); err != nil {
		t.Fatal(err)
	}
	src, mt, size := write(t, dir, "a.heic", "heic")
	if err := s.Put(src, jpg, mt, size); err != nil {
		t.Fatal(err)
	}
	if err := s.RegisterThumb(thumb); err != nil {
		t.Fatal(err)
	}
	n, err := s.Purge(-time.Hour)
	if err != nil || n != 2 {
		t.Fatalf("purge: n=%d err=%v", n, err)
	}
	for _, p := range []string{jpg, thumb} {
		if _, err := os.Stat(p); !os.IsNotExist(err) {
			t.Fatalf("файл должен быть удалён: %s", p)
		}
	}
}

func TestPurgeAllKeepsThumbs(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()

	jpg := filepath.Join(s.Dir(), "a.jpg")
	thumb := filepath.Join(s.Dir(), "a_thumb.jpg")
	if err := os.WriteFile(jpg, []byte("jpg"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(thumb, []byte("thumb"), 0o644); err != nil {
		t.Fatal(err)
	}
	src, mt, size := write(t, dir, "a.heic", "heic")
	if err := s.Put(src, jpg, mt, size); err != nil {
		t.Fatal(err)
	}
	if err := s.RegisterThumb(thumb); err != nil {
		t.Fatal(err)
	}
	n, err := s.PurgeAll()
	if err != nil || n != 1 {
		t.Fatalf("purge all: n=%d err=%v", n, err)
	}
	if _, err := os.Stat(jpg); !os.IsNotExist(err) {
		t.Fatal("jpg должен быть удалён")
	}
	if _, err := os.Stat(thumb); err != nil {
		t.Fatal("миниатюра должна пережить PurgeAll")
	}
	n, err = s.Purge(-time.Hour)
	if err != nil || n != 1 {
		t.Fatalf("purge thumbs: n=%d err=%v", n, err)
	}
	if _, err := os.Stat(thumb); !os.IsNotExist(err) {
		t.Fatal("старая миниатюра должна удаляться Purge")
	}
}

func TestCleanupAdoptsLegacyThumbsAndRemovesOldTemps(t *testing.T) {
	dir := t.TempDir()
	cacheDir := filepath.Join(dir, ".cache")
	if err := os.MkdirAll(cacheDir, 0o755); err != nil {
		t.Fatal(err)
	}
	legacyThumb := filepath.Join(cacheDir, "deadbeef_thumb.jpg")
	oldTemp := filepath.Join(cacheDir, "conv-123.jpg")
	freshTemp := filepath.Join(cacheDir, "thumb-456.jpg")
	for _, p := range []string{legacyThumb, oldTemp, freshTemp} {
		if err := os.WriteFile(p, []byte("data"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	old := time.Now().Add(-2 * time.Hour)
	_ = os.Chtimes(legacyThumb, old, old)
	_ = os.Chtimes(oldTemp, old, old)

	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()

	if _, err := os.Stat(legacyThumb); err != nil {
		t.Fatal("старая миниатюра не должна удаляться")
	}
	var count int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM thumbs WHERE path = ?`, legacyThumb).Scan(&count); err != nil || count != 1 {
		t.Fatalf("legacy thumb not adopted: count=%d err=%v", count, err)
	}
	if _, err := os.Stat(oldTemp); !os.IsNotExist(err) {
		t.Fatal("старый temp должен быть удалён")
	}
	if _, err := os.Stat(freshTemp); err != nil {
		t.Fatal("свежий temp трогать нельзя")
	}
}
