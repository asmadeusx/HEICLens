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
