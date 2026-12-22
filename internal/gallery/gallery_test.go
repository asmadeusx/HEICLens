package gallery

import (
	"os"
	"path/filepath"
	"testing"
)

func mk(t *testing.T, dir string, names ...string) {
	t.Helper()
	for _, n := range names {
		if err := os.WriteFile(filepath.Join(dir, n), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func TestListFiltersAndSorts(t *testing.T) {
	dir := t.TempDir()
	mk(t, dir, "b.heic", "A.HEIC", "c.jpg", "d.heif", "e.png")
	items, err := List(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(items) != 3 {
		t.Fatalf("ожидали 3 файла, получили %d", len(items))
	}
	want := []string{"A.HEIC", "b.heic", "d.heif"}
	for i, w := range want {
		if items[i].Name != w {
			t.Fatalf("позиция %d: ожидали %s, получили %s", i, w, items[i].Name)
		}
	}
}

func TestNavWrapAround(t *testing.T) {
	dir := t.TempDir()
	mk(t, dir, "1.heic", "2.heic", "3.heic")
	items, _ := List(dir)

	prev, next, idx, total := Nav(items, items[0].Path)
	if idx != 0 || total != 3 {
		t.Fatalf("idx=%d total=%d", idx, total)
	}
	if prev != items[2].Path || next != items[1].Path {
		t.Fatal("wrap-around с первого элемента не работает")
	}

	prev, next, _, _ = Nav(items, items[2].Path)
	if prev != items[1].Path || next != items[0].Path {
		t.Fatal("wrap-around с последнего элемента не работает")
	}
}

func TestNavMissing(t *testing.T) {
	dir := t.TempDir()
	mk(t, dir, "1.heic")
	items, _ := List(dir)
	if _, _, idx, _ := Nav(items, filepath.Join(dir, "nope.heic")); idx != -1 {
		t.Fatalf("ожидали idx=-1, получили %d", idx)
	}
}
