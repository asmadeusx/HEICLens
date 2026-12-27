//go:build windows

package main

import (
	"os/exec"
	"strings"
	"syscall"
)

func webview2Version() string {
	keys := []string{
		`HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}`,
		`HKLM\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}`,
		`HKCU\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}`,
	}
	for _, key := range keys {
		cmd := exec.Command("reg", "query", key, "/v", "pv")
		cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
		out, err := cmd.Output()
		if err != nil {
			continue
		}
		fields := strings.Fields(string(out))
		for i, f := range fields {
			if f == "REG_SZ" && i+1 < len(fields) {
				return fields[i+1]
			}
		}
	}
	return "not detected"
}
