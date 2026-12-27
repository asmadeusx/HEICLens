//go:build windows

package main

import (
	"fmt"
	"os/exec"
	"path/filepath"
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

type shFileOpStructW struct {
	hwnd                  uintptr
	wFunc                 uint32
	pFrom                 *uint16
	pTo                   *uint16
	fFlags                uint16
	fAnyOperationsAborted int32
	hNameMappings         uintptr
	lpszProgressTitle     *uint16
}

// moveToRecycleBin отправляет файл в корзину через SHFileOperationW (FO_DELETE + FOF_ALLOWUNDO).
func moveToRecycleBin(path string) error {
	abs, err := filepath.Abs(path)
	if err != nil {
		return err
	}
	u16, err := syscall.UTF16FromString(abs)
	if err != nil {
		return err
	}
	u16 = append(u16, 0) // PCZZWSTR: двойной NUL
	const (
		foDelete          = 3
		fofAllowUndo      = 0x0040
		fofNoConfirmation = 0x0010
		fofNoErrorUI      = 0x0400
	)
	op := shFileOpStructW{
		wFunc:  foDelete,
		pFrom:  &u16[0],
		fFlags: fofAllowUndo | fofNoConfirmation | fofNoErrorUI,
	}
	proc := syscall.NewLazyDLL("shell32.dll").NewProc("SHFileOperationW")
	r, _, callErr := proc.Call(uintptr(unsafe.Pointer(&op)))
	if r != 0 {
		return fmt.Errorf("SHFileOperationW failed (%d): %v", r, callErr)
	}
	if op.fAnyOperationsAborted != 0 {
		return fmt.Errorf("SHFileOperationW aborted")
	}
	return nil
}
