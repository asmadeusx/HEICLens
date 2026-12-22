[🇷🇺 Русский](README.md) | **🇬🇧 English**

# HEICLens

[![CI](https://img.shields.io/github/actions/workflow/status/asmadeusx/HEICLens/ci.yml?branch=main&label=CI)](https://github.com/asmadeusx/HEICLens/actions)
[![Release](https://img.shields.io/github/v/release/asmadeusx/HEICLens)](https://github.com/asmadeusx/HEICLens/releases/latest)
[![License](https://img.shields.io/github/license/asmadeusx/HEICLens)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Windows-blue)

Portable HEIC viewer for Windows. No Store, no codecs, no pain.

![HEICLens](docs/assets/img/screenshot.png)

## Features

- **Portable** — one folder, no install, no registry: unpack and run `HEICLens.exe`.
- **No Store codecs** — the HEIC/HEIF/AVIF decoder is bundled (portable ImageMagick with libheif).
- **Fully local** — photos never leave the machine; network is used only for the update check.
- **Navigation** — drag&drop, system open dialog, ← → arrows cycle through the folder.
- **Instant cache** — reopening is instant (SQLite next to the app).
- **Themes & languages** — dark/light, RU/EN, switched on the fly.

## Quick start

1. Download `HEICLens-win-x64.zip` from [Releases](https://github.com/asmadeusx/HEICLens/releases/latest).
2. Unpack to any folder.
3. Run `HEICLens.exe` and drop a `.heic` file (or use "Open file…").

## Building from source

Requires: [Go](https://go.dev/), [Wails v2](https://wails.io/), [Node.js](https://nodejs.org/) (frontend only), [7-Zip](https://www.7-zip.org/).

```powershell
go install github.com/wailsapp/wails/v2/cmd/wails@latest
cd frontend && npm install && cd ..
./scripts/get-magick.ps1          # downloads portable ImageMagick into build/bin/magick
wails build -platform windows/amd64
```