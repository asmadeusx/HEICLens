🇷🇺 **Русский** | [🇬🇧 English](README_EN.md)

# HEICLens

[![CI](https://img.shields.io/github/actions/workflow/status/asmadeusx/HEICLens/ci.yml?branch=main&label=CI)](https://github.com/asmadeusx/HEICLens/actions)
[![Release](https://img.shields.io/github/v/release/asmadeusx/HEICLens)](https://github.com/asmadeusx/HEICLens/releases/latest)
[![License](https://img.shields.io/github/license/asmadeusx/HEICLens)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Windows-blue)

Портативный просмотр HEIC для Windows. Без Store, кодеков и боли.

![HEICLens](docs/assets/img/screenshot.png)

## Возможности

- **Портативность** — одна папка, без установки и реестра: распакуй архив и запусти `HEICLens.exe`.
- **Без кодеков из Store** — декодер HEIC/HEIF/AVIF уже внутри (портативный ImageMagick с libheif).
- **Всё локально** — фото не покидают компьютер; сеть нужна только для проверки новой версии.
- **Навигация** — drag&drop, диалог открытия, стрелки ← → листают папку по кругу.
- **Мгновенный кэш** — повторное открытие без конвертации (SQLite рядом с приложением).
- **Темы и языки** — тёмная/светлая, RU/EN, переключение на лету.

## Быстрый старт

1. Скачай `HEICLens-win-x64.zip` со страницы [Releases](https://github.com/asmadeusx/HEICLens/releases/latest).
2. Распакуй в любую папку.
3. Запусти `HEICLens.exe` и перетащи в окно `.heic`-файл (или «Открыть файл…»).

## Сборка из исходников

Нужны: [Go](https://go.dev/), [Wails v2](https://wails.io/), [Node.js](https://nodejs.org/) (только для фронтенда), [7-Zip](https://www.7-zip.org/).

```powershell
go install github.com/wailsapp/wails/v2/cmd/wails@latest
cd frontend && npm install && cd ..
./scripts/get-magick.ps1          # скачает portable ImageMagick в build/bin/magick
wails build -platform windows/amd64
```