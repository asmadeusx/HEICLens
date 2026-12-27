//go:build integration

package magick

import (
	"os"
	"path/filepath"
	"testing"
)

func TestConvertHEIC(t *testing.T) {
	mp := os.Getenv("HEICLENS_MAGICK")
	if mp == "" {
		t.Skip("HEICLENS_MAGICK not set")
	}
	src := os.Getenv("HEICLENS_TEST_HEIC")
	if src == "" {
		src = filepath.Join("..", "..", "testdata", "sample.heic")
	}
	if fi, err := os.Stat(src); err != nil || fi.Size() == 0 {
		t.Skip("fixture missing or empty")
	}
	if !HasHEIC(mp) {
		t.Fatal("magick build has no HEIC delegate")
	}
	dst := filepath.Join(t.TempDir(), "out.jpg")
	if err := Convert(mp, src, dst, 80); err != nil {
		t.Fatalf("convert: %v", err)
	}
	if fi, err := os.Stat(dst); err != nil || fi.Size() == 0 {
		t.Fatalf("converted file missing/empty: %v", err)
	}
	if err := Preview(mp, src, filepath.Join(t.TempDir(), "preview.jpg"), 0, 0); err != nil {
		t.Fatalf("preview: %v", err)
	}
	if err := ConvertFrame(mp, src, filepath.Join(t.TempDir(), "rot.jpg"), 80, 0, 90); err != nil {
		t.Fatalf("convert rotated: %v", err)
	}
}

func TestConvertAVIFWEBP(t *testing.T) {
	mp := os.Getenv("HEICLENS_MAGICK")
	if mp == "" {
		t.Skip("HEICLENS_MAGICK not set")
	}
	for _, env := range []string{"HEICLENS_TEST_AVIF", "HEICLENS_TEST_WEBP"} {
		src := os.Getenv(env)
		if src == "" {
			t.Skipf("%s not set", env)
		}
		if fi, err := os.Stat(src); err != nil || fi.Size() == 0 {
			t.Skipf("fixture %s missing", src)
		}
		dst := filepath.Join(t.TempDir(), "out.jpg")
		if err := Convert(mp, src, dst, 80); err != nil {
			t.Fatalf("convert %s: %v", env, err)
		}
		if fi, err := os.Stat(dst); err != nil || fi.Size() == 0 {
			t.Fatalf("%s converted file missing/empty: %v", env, err)
		}
	}
}
