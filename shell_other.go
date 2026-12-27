//go:build !windows

package main

import (
	"os/exec"
	"runtime"
)

func openWithSystem(path string) error {
	cmd := "xdg-open"
	if runtime.GOOS == "darwin" {
		cmd = "open"
	}
	return exec.Command(cmd, path).Run()
}
