package main

import (
	"embed"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"

	"heiclens/internal/version"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	if len(os.Args) > 1 && os.Args[1] == "--version" {
		fmt.Println(version.Version)
		return
	}

	baseDir := exeDir()
	app := NewApp(baseDir)
	if p := firstOpenArg(os.Args[1:], ""); p != "" {
		app.SetInitialPath(p)
	}
	// Профиль WebView2 (localStorage: тема, язык, режим ленты) храним в .cache,
	// чтобы удаление .cache полностью сбрасывало приложение без следов в %APPDATA%.
	webviewDir := filepath.Join(baseDir, ".cache", "webview")
	_ = os.MkdirAll(webviewDir, 0o755)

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
		AssetServer:      &assetserver.Options{Assets: assets, Handler: http.HandlerFunc(app.serveAsset)},
		OnStartup:        app.startup,
		OnBeforeClose:    app.beforeClose,
		OnShutdown:       app.shutdown,
		DragAndDrop:      &options.DragAndDrop{EnableFileDrop: true},
		SingleInstanceLock: &options.SingleInstanceLock{
			UniqueId: "asmadeusx-heiclens",
			OnSecondInstanceLaunch: func(data options.SecondInstanceData) {
				app.HandleSecondInstance(data.Args, data.WorkingDirectory)
			},
		},
		Windows: &windows.Options{
			WebviewUserDataPath: webviewDir,
		},
		Bind: []interface{}{app},
	}); err != nil {
		log.Fatal(err)
	}
}
