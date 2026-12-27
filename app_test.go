package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestValidateSettingValue(t *testing.T) {
	ok := []struct {
		key, in, want string
	}{
		{"jpeg.quality", " 80 ", "80"},
		{"jpeg.quality", "100", "100"},
		{"cache.max_mb", "0", "0"},
		{"cache.max_mb", "256", "256"},
		{"cache.purge_on_exit", "1", "1"},
		{"slideshow.sec", "60", "60"},
		{"last.path", `C:\photos\a.heic`, `C:\photos\a.heic`},
	}
	for _, tc := range ok {
		got, err := validateSettingValue(tc.key, tc.in)
		if err != nil || got != tc.want {
			t.Fatalf("validateSettingValue(%q, %q) = %q, %v; want %q, nil", tc.key, tc.in, got, err, tc.want)
		}
	}

	bad := []struct{ key, in string }{
		{"jpeg.quality", "0"},
		{"jpeg.quality", "101"},
		{"jpeg.quality", "abc"},
		{"cache.max_mb", "-1"},
		{"cache.purge_on_exit", "true"},
		{"slideshow.sec", "0"},
		{"slideshow.sec", "61"},
	}
	for _, tc := range bad {
		if _, err := validateSettingValue(tc.key, tc.in); err == nil {
			t.Fatalf("validateSettingValue(%q, %q) expected error", tc.key, tc.in)
		}
	}
}

func TestGetFileStampChangesOnModify(t *testing.T) {
	dir := t.TempDir()
	app := NewApp(dir)
	defer app.shutdown(context.Background())
	p := filepath.Join(dir, "a.heic")
	if err := os.WriteFile(p, []byte("one"), 0o644); err != nil {
		t.Fatal(err)
	}
	s1, err := app.GetFileStamp(p)
	if err != nil || s1 == "" {
		t.Fatalf("stamp1=%q err=%v", s1, err)
	}
	if err := os.WriteFile(p, []byte("two-two"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(p, time.Now().Add(time.Second), time.Now().Add(time.Second)); err != nil {
		t.Fatal(err)
	}
	s2, err := app.GetFileStamp(p)
	if err != nil || s2 == "" {
		t.Fatalf("stamp2=%q err=%v", s2, err)
	}
	if s1 == s2 {
		t.Fatal("stamp should change after file modification")
	}
	if _, err := app.GetFileStamp(dir); err == nil {
		t.Fatal("directory stamp must fail")
	}
}

func TestFirstOpenArgAndQueue(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "photo.heic")
	if err := os.WriteFile(file, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := firstOpenArg([]string{"--flag", file}, dir); got != file {
		t.Fatalf("absolute arg: got %q want %q", got, file)
	}
	if got := firstOpenArg([]string{"photo.heic"}, dir); got != file {
		t.Fatalf("relative arg: got %q want %q", got, file)
	}
	if got := firstOpenArg([]string{"--flag", "missing.heic"}, dir); got != "" {
		t.Fatalf("missing arg must be ignored, got %q", got)
	}

	app := NewApp(dir)
	defer app.shutdown(context.Background())
	app.SetInitialPath(file)
	app.HandleSecondInstance([]string{"photo.heic"}, dir)
	if got := app.TakeOpenPath(); got != file {
		t.Fatalf("initial path: got %q", got)
	}
	if got := app.TakeOpenPath(); got != file {
		t.Fatalf("second instance path: got %q", got)
	}
	if got := app.TakeOpenPath(); got != "" {
		t.Fatalf("queue must be empty, got %q", got)
	}
}

func TestOpenWithSystemValidation(t *testing.T) {
	dir := t.TempDir()
	app := NewApp(dir)
	defer app.shutdown(context.Background())

	if err := app.OpenWithSystem(filepath.Join(dir, "missing.mov")); err == nil {
		t.Fatal("missing file must fail")
	}
	txt := filepath.Join(dir, "note.txt")
	if err := os.WriteFile(txt, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := app.OpenWithSystem(txt); err == nil {
		t.Fatal("non-video extension must fail")
	}
}

func TestMetaCacheStampAndEviction(t *testing.T) {
	c := newMetaCache()
	c.setExif("a", "s1", map[string]string{"Make": "X"})
	if m, ok := c.getExif("a", "s1"); !ok || m["Make"] != "X" {
		t.Fatalf("cache miss: %v %v", m, ok)
	}
	if _, ok := c.getExif("a", "s2"); ok {
		t.Fatal("stamp change must invalidate cache")
	}
	for i := 0; i < maxMetaCache+2; i++ {
		c.setFrames(string(rune('A'+i)), "s", i)
	}
	if _, ok := c.getFrames("a", "s1"); ok {
		t.Fatal("old entries must be evicted")
	}
}

func TestCopyPathAndExplorerValidation(t *testing.T) {
	dir := t.TempDir()
	app := NewApp(dir)
	defer app.shutdown(context.Background())
	if err := app.CopyPath(""); err == nil {
		t.Fatal("empty path must fail")
	}
	if err := app.OpenInExplorer(filepath.Join(dir, "missing.heic")); err == nil {
		t.Fatal("missing path must fail")
	}
}

func TestAssetHandler(t *testing.T) {
	dir := t.TempDir()
	app := NewApp(dir)
	defer app.shutdown(context.Background())

	name := "0123456789abcdef0123456789abcdef.jpg"
	previewName := "0123456789abcdef0123456789abcdef_preview.jpg"
	if err := os.WriteFile(filepath.Join(app.store.Dir(), previewName), []byte("preview-data"), 0o644); err != nil {
		t.Fatal(err)
	}
	target := filepath.Join(app.store.Dir(), name)
	if err := os.WriteFile(target, []byte("jpeg-data"), 0o644); err != nil {
		t.Fatal(err)
	}
	rr := httptest.NewRecorder()
	app.serveAsset(rr, httptest.NewRequest(http.MethodGet, "/__img/"+name, nil))
	if rr.Code != http.StatusOK || rr.Body.String() != "jpeg-data" {
		t.Fatalf("serve: code=%d body=%q", rr.Code, rr.Body.String())
	}
	if rr.Header().Get("Content-Type") != "image/jpeg" {
		t.Fatalf("content-type=%q", rr.Header().Get("Content-Type"))
	}

	badPaths := []string{
		"/__img/../" + name,
		"/__img/deadbeef.jpg",
		"/__img/" + name + "/extra",
		"/other/" + name,
	}
	for _, p := range badPaths {
		rr := httptest.NewRecorder()
		app.serveAsset(rr, httptest.NewRequest(http.MethodGet, p, nil))
		if rr.Code != http.StatusNotFound {
			t.Fatalf("path %q: code=%d want 404", p, rr.Code)
		}
	}
	rr = httptest.NewRecorder()
	app.serveAsset(rr, httptest.NewRequest(http.MethodGet, "/__img/"+previewName, nil))
	if rr.Code != http.StatusOK || rr.Body.String() != "preview-data" {
		t.Fatalf("preview serve: code=%d body=%q", rr.Code, rr.Body.String())
	}
	rr = httptest.NewRecorder()
	app.serveAsset(rr, httptest.NewRequest(http.MethodPost, "/__img/"+name, nil))
	if rr.Code != http.StatusMethodNotAllowed {
		t.Fatalf("post: code=%d", rr.Code)
	}
}

func TestConversionGateForegroundBeatsBackground(t *testing.T) {
	g := newConversionGate()
	if !g.acquireBG() {
		t.Fatal("expected first bg slot")
	}
	bgResult := make(chan bool, 1)
	go func() { bgResult <- g.acquireBG() }()
	g.acquireFG()
	select {
	case ok := <-bgResult:
		if ok {
			t.Fatal("queued background must be canceled by foreground")
		}
	case <-time.After(time.Second):
		t.Fatal("background acquire did not return after foreground started")
	}
	g.releaseFG()
	g.releaseBG()

	g.acquireFG()
	if g.acquireBG() {
		t.Fatal("background must be skipped while foreground is active")
	}
	g.releaseFG()
}

func TestConversionGateForegroundWaitQueue(t *testing.T) {
	g := newConversionGate()
	g.acquireFG()
	g.acquireFG()
	third := make(chan struct{})
	go func() {
		g.acquireFG()
		close(third)
	}()
	select {
	case <-third:
		t.Fatal("third foreground request must wait for a slot")
	case <-time.After(20 * time.Millisecond):
	}
	g.releaseFG()
	select {
	case <-third:
	case <-time.After(time.Second):
		t.Fatal("third foreground request was not woken")
	}
	g.releaseFG()
	g.releaseFG()
}
