package main

import (
	"embed"
	"fmt"
	"log"
	"os"

	"heiclens/internal/version"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	if len(os.Args) > 1 && os.Args[1] == "--version" {
		fmt.Println(version.Version)
		return
	}

	app := NewApp(exeDir())

	debug := options.Debug{
		OpenInspectorOnStartup: os.Getenv("HEICLENS_DEVTOOLS") == "1",
	}

	if err := wails.Run(&options.App{
		Debug:            debug,
		Title:            "HEICLens",
		Width:            1100,
		Height:           750,
		MinWidth:         800,
		MinHeight:        600,
		BackgroundColour: &options.RGBA{R: 18, G: 18, B: 18, A: 255},
		AssetServer:      &assetserver.Options{Assets: assets},
		OnStartup:        app.startup,
		OnBeforeClose:    app.beforeClose,
		OnShutdown:       app.shutdown,
		DragAndDrop:      &options.DragAndDrop{EnableFileDrop: true},
		Bind:             []interface{}{app},
	}); err != nil {
		log.Fatal(err)
	}
}
