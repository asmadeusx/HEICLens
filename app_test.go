package main

import "testing"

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
