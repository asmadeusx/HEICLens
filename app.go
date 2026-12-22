package main

import (
	"context"

	"heiclens/internal/version"
)

type App struct {
	ctx context.Context
}

func NewApp() *App { return &App{} }

func (a *App) startup(ctx context.Context) { a.ctx = ctx }

type VersionInfo struct {
	Version string `json:"version"`
	Commit  string `json:"commit"`
	Date    string `json:"date"`
}

// GetVersion — для About в UI.
func (a *App) GetVersion() VersionInfo {
	return VersionInfo{Version: version.Version, Commit: version.Commit, Date: version.Date}
}
