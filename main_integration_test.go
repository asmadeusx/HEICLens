//go:build integration

package main

import (
	"context"
	"os"
	"testing"
)

func TestOpenHEICEndToEnd(t *testing.T) {
	src := os.Getenv("HEICLENS_TEST_HEIC")
	if src == "" {
		src = "testdata/sample.heic"
	}
	if fi, err := os.Stat(src); err != nil || fi.Size() == 0 {
		t.Skip("no HEIC fixture")
	}
	if os.Getenv("HEICLENS_MAGICK") == "" {
		t.Skip("HEICLENS_MAGICK not set")
	}

	app := NewApp(t.TempDir())
	defer app.shutdown(context.Background())

	res, err := app.OpenHEIC(src)
	if err != nil {
		t.Fatalf("OpenHEIC: %v", err)
	}
	if res.ImageURL == "" || res.Total < 1 || res.Index < 0 {
		t.Fatalf("bad result: %+v", res)
	}

	res2, err := app.OpenHEIC(src) // второй вызов обязан прийти из кэша
	if err != nil || res2.ImageURL != res.ImageURL {
		t.Fatalf("cache hit failed: %+v err=%v", res2, err)
	}
}
