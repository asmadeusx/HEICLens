// Package magick — обёртка над портативным magick.exe: поиск, проверка HEIC, конвертация.
package magick

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// ErrCanceled возвращается, когда родительский контекст конвертации отменён
// (например, фоновый prefetch вытеснен foreground-запросом).
var ErrCanceled = errors.New("conversion canceled")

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
	return "", &Error{Code: ErrCodeNotFound, Detail: "magick.exe not found next to app, in HEICLENS_MAGICK or PATH"}
}

// HasHEIC проверяет, что сборка magick умеет декодировать HEIC.
func HasHEIC(magickPath string) bool {
	cmd := exec.Command(magickPath, "-list", "format")
	hideWindow(cmd)
	out, err := cmd.Output()
	if err != nil {
		return false
	}
	return strings.Contains(string(out), "HEIC")
}

// Convert декодирует первый кадр HEIC/HEIF/AVIF в JPEG с качеством quality (1..100).
// quality вне диапазона = 80 по умолчанию (как в настройках приложения).
func Convert(mp, src, dst string, quality int) error {
	return ConvertFrame(mp, src, dst, quality, 0, 0)
}

// ConvertFrame декодирует указанный кадр контейнера (0-based) в JPEG
// с опциональным поворотом на rotation градусов (0/90/180/270).
func ConvertFrame(mp, src, dst string, quality, frame, rotation int) error {
	return ConvertFrameContext(context.Background(), mp, src, dst, quality, frame, rotation)
}

// ConvertFrameContext — как ConvertFrame, но процесс magick можно отменить
// через parent context.
func ConvertFrameContext(parent context.Context, mp, src, dst string, quality, frame, rotation int) error {
	if quality <= 0 || quality > 100 {
		quality = 80
	}
	if frame < 0 {
		frame = 0
	}
	rotation = normalizeRotation(rotation)
	ctx, cancel := context.WithTimeout(parent, 60*time.Second)
	defer cancel()
	args := []string{
		fmt.Sprintf("%s[%d]", src, frame),
		"-auto-orient",
		"-colorspace", "sRGB",
	}
	if rotation != 0 {
		args = append(args, "-rotate", strconv.Itoa(rotation))
	}
	args = append(args, "-quality", strconv.Itoa(quality), dst)
	// -auto-orient: применяем Orientation из EXIF (iPhone часто ставит 6/8)
	// -colorspace sRGB: конвертируем Display P3 → sRGB для корректных цветов на всех дисплеях
	cmd := exec.CommandContext(ctx, mp, args...)
	hideWindow(cmd)
	out, err := cmd.CombinedOutput()
	if err != nil {
		if parent.Err() != nil {
			return ErrCanceled
		}
		return &Error{Code: ErrCodeConvert, Detail: strings.TrimSpace(string(out)) + ": " + err.Error()}
	}
	return nil
}

func normalizeRotation(deg int) int {
	deg %= 360
	if deg < 0 {
		deg += 360
	}
	switch deg {
	case 90, 180, 270:
		return deg
	default:
		return 0
	}
}

// Preview создаёт уменьшенную копию кадра (до 2560px) для быстрого показа.
func Preview(mp, src, dst string, frame, rotation int) error {
	return PreviewContext(context.Background(), mp, src, dst, frame, rotation)
}

// PreviewContext — как Preview, с отменой через parent context.
func PreviewContext(parent context.Context, mp, src, dst string, frame, rotation int) error {
	if frame < 0 {
		frame = 0
	}
	rotation = normalizeRotation(rotation)
	ctx, cancel := context.WithTimeout(parent, 30*time.Second)
	defer cancel()
	args := []string{
		fmt.Sprintf("%s[%d]", src, frame),
		"-auto-orient",
		"-colorspace", "sRGB",
	}
	if rotation != 0 {
		args = append(args, "-rotate", strconv.Itoa(rotation))
	}
	args = append(args, "-thumbnail", "2560x2560>", "-strip", "-quality", "85", dst)
	cmd := exec.CommandContext(ctx, mp, args...)
	hideWindow(cmd)
	out, err := cmd.CombinedOutput()
	if err != nil {
		if parent.Err() != nil {
			return ErrCanceled
		}
		return &Error{Code: ErrCodeConvert, Detail: strings.TrimSpace(string(out)) + ": " + err.Error()}
	}
	return nil
}

// Thumb создаёт миниатюру 256x256 (без апскейла) для ленты.
func Thumb(mp, src, dst string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, mp, src+"[0]", "-auto-orient", "-colorspace", "sRGB", "-thumbnail", "256x256>", "-strip", "-quality", "70", dst)
	hideWindow(cmd)
	out, err := cmd.CombinedOutput()
	if err != nil {
		return &Error{Code: ErrCodeConvert, Detail: strings.TrimSpace(string(out)) + ": " + err.Error()}
	}
	return nil
}

// Exif возвращает геометрию и EXIF-поля первого кадра (ключи без префикса exif:).
func Exif(mp, src string) (map[string]string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, mp, "identify", "-format", "%wx%h\n%[EXIF:*]", src+"[0]")
	hideWindow(cmd)
	out, err := cmd.CombinedOutput()
	if err != nil {
		return nil, &Error{Code: ErrCodeConvert, Detail: strings.TrimSpace(string(out)) + ": " + err.Error()}
	}
	res := map[string]string{}
	lines := strings.Split(strings.TrimSpace(string(out)), "\n")
	if len(lines) == 0 {
		return res, nil
	}
	if geo := strings.Fields(lines[0]); len(geo) > 0 && strings.Contains(geo[0], "x") {
		res["Geometry"] = geo[0]
	}
	for _, ln := range lines[1:] {
		kv := strings.SplitN(ln, "=", 2)
		if len(kv) != 2 {
			continue
		}
		k := strings.TrimPrefix(strings.TrimSpace(kv[0]), "exif:")
		v := strings.TrimSpace(kv[1])
		if k == "" || v == "" {
			continue
		}
		res[k] = v
	}
	return res, nil
}

// FrameCount возвращает количество кадров в контейнере (для burst/Live Photo).
func FrameCount(mp, src string) (int, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, mp, "identify", "-format", "%n", src)
	hideWindow(cmd)
	out, err := cmd.Output()
	if err != nil {
		return 0, &Error{Code: ErrCodeConvert, Detail: strings.TrimSpace(string(out)) + ": " + err.Error()}
	}
	n, err := strconv.Atoi(strings.TrimSpace(string(out)))
	if err != nil {
		return 0, &Error{Code: ErrCodeConvert, Detail: "invalid frame count: " + string(out)}
	}
	return n, nil
}
