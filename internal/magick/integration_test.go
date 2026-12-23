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
}
