// Package magick — обёртка над портативным magick.exe: поиск, проверка HEIC, конвертация.
package magick

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

// Коды ошибок для i18n на фронтенде.
const (
	ErrCodeNotFound = "magickNotFound"
	ErrCodeConvert  = "convertFailed"
)

type Error struct {
	Code   string
	Detail string
}

func (e *Error) Error() string { return e.Code + ": " + e.Detail }

func fileExists(p string) bool {
	fi, err := os.Stat(p)
	return err == nil && !fi.IsDir() && fi.Size() > 0
}

// Find: env HEICLENS_MAGICK (CI) → magick/magick.exe рядом с приложением → PATH.
func Find() (string, error) {
	if p := os.Getenv("HEICLENS_MAGICK"); p != "" && fileExists(p) {
		return p, nil
	}
	if exe, err := os.Executable(); err == nil {
		p := filepath.Join(filepath.Dir(exe), "magick", "magick.exe")
		if fileExists(p) {
			return p, nil
		}
	}
	for _, name := range []string{"magick.exe", "magick"} {
		if p, err := exec.LookPath(name); err == nil {
			return p, nil
		}
	}
	return "", &Error{Code: ErrCodeNotFound}
}

// HasHEIC — есть ли у сборки делегат HEIC.
func HasHEIC(magickPath string) bool {
	cmd := exec.Command(magickPath, "-list", "format")
	hideWindow(cmd)
	out, err := cmd.Output()
	if err != nil {
		return false
	}
	return strings.Contains(string(out), "HEIC")
}

// Convert пишет основное изображение ([0], не thumbnail) в dst (jpg/png по расширению).
func Convert(magickPath, src, dst string) error {
	if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
		return &Error{Code: ErrCodeConvert, Detail: err.Error()}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	cmd := exec.CommandContext(ctx, magickPath, src+"[0]", "-quality", "92", dst)
	hideWindow(cmd)
	out, err := cmd.CombinedOutput()
	if err != nil {
		return &Error{Code: ErrCodeConvert, Detail: fmt.Sprintf("%v: %s", err, strings.TrimSpace(string(out)))}
	}
	if !fileExists(dst) {
		return &Error{Code: ErrCodeConvert, Detail: "empty output"}
	}
	return nil
}
