// Package version — значения инжектятся через ldflags в CI. Не хардкодить.
package version

var (
	Version = "dev"
	Commit  = "none"
	Date    = "unknown"
)
