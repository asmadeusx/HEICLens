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

func TestListEmptyDir(t *testing.T) {
	items, err := List(t.TempDir())
	if err != nil || len(items) != 0 {
		t.Fatalf("empty dir: items=%d err=%v", len(items), err)
	}
}

func TestListUnicodeSortAndFilter(t *testing.T) {
	dir := t.TempDir()
	for _, n := range []string{"Яблоко.heic", "apple.HEIC", "banane.webp", "ignore.txt", "Фото.AVIF"} {
		if err := os.WriteFile(filepath.Join(dir, n), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	items, err := List(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(items) != 4 {
		t.Fatalf("want 4 supported, got %d", len(items))
	}
	want := []string{"apple.HEIC", "banane.webp", "Фото.AVIF", "Яблоко.heic"}
	for i, w := range want {
		if items[i].Name != w {
			t.Fatalf("sort[%d]=%s want %s", i, items[i].Name, w)
		}
	}
}

func TestFindLiveVideo(t *testing.T) {
	dir := t.TempDir()
	heic := filepath.Join(dir, "IMG_1.HEIC")
	if err := os.WriteFile(heic, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, ok := FindLiveVideo(heic); ok {
		t.Fatal("no mov yet, must be false")
	}
	mov := filepath.Join(dir, "IMG_1.MOV")
	if err := os.WriteFile(mov, []byte("video"), 0o644); err != nil {
		t.Fatal(err)
	}
	got, ok := FindLiveVideo(heic)
	if !ok || !samePath(got, mov) {
		t.Fatalf("want mov, got %q ok=%v", got, ok)
	}
	if err := os.WriteFile(mov, []byte{}, 0o644); err != nil {
		t.Fatal(err)
	}
	if _, ok := FindLiveVideo(heic); ok {
		t.Fatal("empty mov must be ignored")
	}
}

func TestFindLiveVideoCaseAndPreference(t *testing.T) {
	dir := t.TempDir()
	heic := filepath.Join(dir, "IMG_2.HEIC")
	if err := os.WriteFile(heic, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	mp4 := filepath.Join(dir, "img_2.Mp4")
	if err := os.WriteFile(mp4, []byte("video"), 0o644); err != nil {
		t.Fatal(err)
	}
	got, ok := FindLiveVideo(heic)
	if !ok || !samePath(got, mp4) {
		t.Fatalf("want mp4 %q, got %q ok=%v", mp4, got, ok)
	}
	mov := filepath.Join(dir, "IMG_2.MoV")
	if err := os.WriteFile(mov, []byte("video"), 0o644); err != nil {
		t.Fatal(err)
	}
	got, ok = FindLiveVideo(heic)
	if !ok || !samePath(got, mov) {
		t.Fatalf("want mov %q, got %q ok=%v", mov, got, ok)
	}
}
