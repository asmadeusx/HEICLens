//go:build integration

package main

import (
	"context"
	"os"
	"testing"
	"time"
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
	if res.Total < 1 || res.Index < 0 {
		t.Fatalf("bad result: %+v", res)
	}

	url, err := app.GetImage(src, 0)
	if err != nil || url == "" {
		t.Fatalf("GetImage: %v", err)
	}
}

func TestPrefetchWarmsNeighbors(t *testing.T) {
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
		t.Fatal(err)
	}
	if res.Total < 2 {
		t.Skip("need >= 2 files in folder") // в CI фикстур один — честный skip
	}
	deadline := time.Now().Add(20 * time.Second)
	for time.Now().Before(deadline) {
		fi, err := os.Stat(res.Next)
		if err == nil {
			if _, hit, _ := app.store.Get(res.Next, fi.ModTime(), fi.Size()); hit {
				return
			}
		}
		time.Sleep(200 * time.Millisecond)
	}
	t.Fatal("neighbor not prefetched within 20s")
}

func TestGetPreviewURL(t *testing.T) {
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
	url, err := app.GetPreview(src, 0)
	if err != nil || url == "" {
		t.Fatalf("GetPreview: url=%q err=%v", url, err)
	}
	if len(url) < len("/__img/") || url[:len("/__img/")] != "/__img/" {
		t.Fatalf("unexpected preview url: %q", url)
	}
}

func TestGetThumb(t *testing.T) {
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
	if _, err := app.OpenHEIC(src); err != nil {
		t.Fatal(err)
	}
	url, err := app.GetThumb(src)
	if err != nil || url == "" {
		t.Fatalf("GetThumb: %v", err)
	}
}
