//go:build windows

package main

import (
	"fmt"
	"os/exec"
	"syscall"
	"unsafe"
)

// openWithSystem открывает файл системным приложением через ShellExecuteW
// (без промежуточного консольного rundll32/cmd).
func openWithSystem(path string) error {
	verb, err := syscall.UTF16PtrFromString("open")
	if err != nil {
		return err
	}
	file, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return err
	}
	proc := syscall.NewLazyDLL("shell32.dll").NewProc("ShellExecuteW")
	const swShowNormal = 1
	r, _, callErr := proc.Call(
		0,
		uintptr(unsafe.Pointer(verb)),
		uintptr(unsafe.Pointer(file)),
		0,
		0,
		swShowNormal,
	)
	// ShellExecuteW возвращает значение > 32 при успехе.
	if r <= 32 {
		return fmt.Errorf("ShellExecuteW failed (%d): %v", r, callErr)
	}
	return nil
}

// revealInExplorer открывает проводник с выделением файла (или саму папку).
func revealInExplorer(path string) error {
	cmd := exec.Command("explorer.exe", "/select,"+path)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return cmd.Start()
}
