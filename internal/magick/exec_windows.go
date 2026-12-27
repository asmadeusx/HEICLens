//go:build windows

package magick

import (
	"os/exec"
	"syscall"
)

// hideWindow гасит консольное окно дочернего процесса (magick.exe — консольное приложение,
// а наш exe собран с GUI-subsystem, поэтому Windows рисует ему новую консоль).
func hideWindow(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
}
