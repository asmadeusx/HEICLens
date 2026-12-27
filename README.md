🇷🇺 **Русский** | [🇬🇧 English](README_EN.md)

# HEICLens

[![CI](https://img.shields.io/github/actions/workflow/status/asmadeusx/HEICLens/ci.yml?branch=main&label=CI)](https://github.com/asmadeusx/HEICLens/actions)
[![Release](https://img.shields.io/github/v/release/asmadeusx/HEICLens)](https://github.com/asmadeusx/HEICLens/releases/latest)
[![License](https://img.shields.io/github/license/asmadeusx/HEICLens)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Windows-blue)

Портативный просмотр HEIC / HEIF / AVIF / WEBP для Windows. Без Store, кодеков и боли.

![HEICLens](docs/assets/img/screenshot.png)

## Возможности

- **Портативность** — одна папка, без установки и реестра: распакуй архив и запусти `HEICLens.exe`.
- **Без кодеков из Store** — декодер HEIC/HEIF/AVIF/WEBP уже внутри (портативный ImageMagick с libheif).
- **Всё локально** — фото не покидают компьютер; сеть нужна только для проверки новой версии.
- **Открытие извне** — путь можно передать аргументом (`HEICLens.exe photo.heic`), папкой или через «Открыть с помощью»; второй экземпляр передаёт файл в уже открытое окно.
- **Навигация** — drag&drop файла или папки, диалог открытия, стрелки ← → по кругу, удержание для автолистания.
- **Лента миниатюр** — три режима: полоса / сетка / карусель (`V`), клик = открыть, автоскролл к текущему кадру.
- **Zoom / Pan / Fit** — колесо к курсору, перетаскивание, двойной клик 1:1 ↔ fit, `1` / `0`, полный экран `F`.
- **Slideshow** — автолистание по таймеру, пауза пробелом, интервал в настройках.
- **Live Photo** — бейдж «Live» при соседнем `.MOV`, клик открывает видео системным плеером.
- **Многокадровые контейнеры** — переключение кадров кнопками под фото, `PageUp`/`PageDown` или `[`/`]`.
- **Быстрое превью** — для показа готовится кадр до 2560px, полноразмер догружается при зуме/1:1; оба отдаются локально по URL без base64.
- **Контекстное меню** — правый клик по фото: сохранить как JPG, скопировать путь, показать в проводнике.
- **EXIF-панель** — камера, дата, экспозиция, объектив, цветовой профиль, кадры контейнера; локализованные подписи и форматирование.
- **Сохранить как JPG** — копия текущего кадра через системный диалог.
- **Настройки** — качество JPEG, лимит кэша, очистка при выходе, тема «как в системе», интервал slideshow.
- **Темы и языки** — тёмная / светлая / системная, RU / EN на лету.
- **Мгновенный кэш** — SQLite + JPG + миниатюры рядом с приложением; повторное открытие без конвертации.

## Форматы

| Вход | Выход |
|---|---|
| `.heic` / `.heif` (iPhone), `.avif`, `.webp` | просмотр; «Сохранить как JPG» |

## Горячие клавиши

| Клавиши | Действие |
|---|---|
| `← / → / Backspace` | листание по кругу |
| `Space` | следующий кадр; во время slideshow — пауза |
| `Home / End` | первый / последний кадр |
| `1 / 0` | 100% / вписать |
| колесо / drag / dblclick | зум к курсору / pan / 1:1 ↔ fit |
| `F` / `V` | полный экран / режим ленты |
| `PageUp / PageDown`, `[` / `]` | предыдущий / следующий кадр контейнера |
| `Esc` | закрыть тост и панель EXIF |

## Настройки

- Качество JPEG (по умолчанию **80**); смена качества очищает кэш, чтобы не отдавать старые JPG.
- Лимит кэша в МБ (по умолчанию **100**, `0` = без лимита).
- Очищать кэш при выходе (по умолчанию **включено**).
- Тема: как в системе / тёмная / светлая.
- Интервал slideshow в секундах (по умолчанию **3**).

## Кэш и приватность

- Кэш лежит в `.cache` рядом с `HEICLens.exe`: `heiclens.db` (SQLite) + сконвертированные JPG + миниатюры `*_thumb.jpg`.
- Профиль WebView2 (тема, язык, режим ленты) хранится в `.cache\webview` — всё портативно, следов в `%APPDATA%` нет.
- При выходе с включённой очисткой удаляются JPG; миниатюры переживают очистку (имя содержит mtime, устареть не могут) — лента мгновенна со второй сессии.
- Миниатюры и превью учитываются в лимите кэша и удаляются по TTL (7 дней) / LRU; лимит применяется сразу после конвертации. Записи старше 7 дней и превышение лимита вычищаются автоматически.
- Телеметрии нет. Единственный сетевой запрос — проверка новой версии на GitHub.

## Требования

- Windows 10 1809+ / Windows 11, x64.
- WebView2 Evergreen Runtime (есть в Windows 11 и обновлённой Windows 10; при отсутствии — установщик Evergreen с сайта Microsoft).

## Быстрый старт

1. Скачай архив `win-x64` со страницы [Releases](https://github.com/asmadeusx/HEICLens/releases/latest).
2. Распакуй в любую папку.
3. Запусти `HEICLens.exe` и перетащи `.heic` (или папку) в окно, либо «Открыть файл…».

## Сборка из исходников

Нужны: [Go](https://go.dev/), [Wails v2](https://wails.io/), [Node.js](https://nodejs.org/) (только для фронтенда), [7-Zip](https://www.7-zip.org/).

```powershell
go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.2
cd frontend && npm ci && npm test && npm run build && cd ..
node scripts/check-i18n.mjs
./scripts/get-magick.ps1          # portable ImageMagick в build/bin/magick
./scripts/trim-magick.ps1         # опционально: вычистка неиспользуемых делегатов
wails build -platform windows/amd64
gofmt -l . && go vet ./... && go test ./...   # формат, vet и юнит-тесты
# интеграционные (нужен magick и фикстур):
$env:HEICLENS_MAGICK = "$PWD\build\bin\magick\magick.exe"
$env:HEICLENS_TEST_HEIC = "$PWD\testdata\sample.heic"
go test -tags integration ./...
```

## Размер и движок — честно

Архив весит **~110 МБ**: portable-сборка ImageMagick — статический single-exe (~253 МБ на диске) со всеми делегатами внутри, поэтому «вычистить» его нельзя. Мы сознательно выбрали корректность (цвет P3→sRGB, ориентация, AVIF через libheif) вместо веса. Своп движка на `heif-convert` (~10 МБ) рассматривается на будущее; скрипт `trim-magick.ps1` оставлен на случай dll-сборки.

## Лицензии и кредиты

- Лицензия проекта — см. [LICENSE](LICENSE).
- ImageMagick — ImageMagick License; libheif / libde265 — LGPL; libaom / dav1d / libwebp — BSD; lcms — MIT. Тексты лежат в `build/bin/magick/LICENSE.txt` и `NOTICE.txt` внутри архива.
- Иконка: «Images pictures photos» — Laura Reen, CC BY 4.0.
- Участие: [CONTRIBUTING.md](CONTRIBUTING.md) · Безопасность: [SECURITY.md](SECURITY.md).

## Troubleshooting

- **Не запускается / белый экран** — установи WebView2 Evergreen Runtime.
- **SmartScreen предупреждает** — файл скачан из интернета; «Подробнее» → «Выполнить в любом случае» (подпись не используется).
- **Сброс настроек и кэша** — закрой приложение и удали папку `.cache` рядом с exe.
- **Цвета кажутся другими** — конвертация идёт в sRGB; на широкогамутных дисплеях оттенки могут отличаться от оригинала P3.