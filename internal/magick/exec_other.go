//go:build !windows

package magick

import "os/exec"

func hideWindow(cmd *exec.Cmd) {}
