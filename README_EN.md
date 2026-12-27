[🇷🇺 Русский](README.md) | 🇬🇧 **English**

# HEICLens

[![CI](https://img.shields.io/github/actions/workflow/status/asmadeusx/HEICLens/ci.yml?branch=main&label=CI)](https://github.com/asmadeusx/HEICLens/actions)
[![Release](https://img.shields.io/github/v/release/asmadeusx/HEICLens)](https://github.com/asmadeusx/HEICLens/releases/latest)
[![License](https://img.shields.io/github/license/asmadeusx/HEICLens)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Windows-blue)
![Go](https://img.shields.io/github/go-mod/go-version/asmadeusx/HEICLens)
![E2E](https://img.shields.io/badge/E2E-Playwright-45ba4b)
![SBOM](https://img.shields.io/badge/SBOM-SPDX-6f42c1)

Portable HEIC / HEIF / AVIF / WEBP viewer for Windows. No Store, no codecs, no pain.

| Viewer | EXIF | Context menu |
|---|---|---|
| ![HEICLens](docs/assets/img/screenshot.png) | ![EXIF](docs/assets/img/screenshot-exif.png) | ![Menu](docs/assets/img/screenshot-context.png) |

## Features

- **Portable** — one folder, no install, no registry: unzip and run `HEICLens.exe`.
- **No Store codecs** — HEIC/HEIF/AVIF/WEBP decoder bundled (portable ImageMagick with libheif).
- **Fully local** — photos never leave your machine; network is used only for the update check.
- **Open from outside** — pass a path as an argument (`HEICLens.exe photo.heic`), a folder, or use "Open with"; a second instance hands the file to the already running window.
- **Navigation** — drag & drop a file or a folder, open dialog, ← → wrap-around, hold to auto-advance.
- **Thumbnail strip** — three modes: strip / grid / carousel (`V`), click to open, auto-scroll to current.
- **Zoom / Pan / Fit** — wheel zoom at cursor, drag to pan, double-click 1:1 ↔ fit, `1` / `0`, fullscreen `F`.
- **Slideshow** — timed auto-advance, space to pause, interval in settings.
- **Live Photo** — "Live" badge when a sibling `.MOV` exists; click opens the video in the system player.
- **Multi-frame containers** — switch frames with the buttons under the photo, `PageUp`/`PageDown` or `[`/`]`.
- **Fast preview** — a frame up to 2560px is prepared for display; full resolution loads on zoom/1:1; both served locally via URL without base64.
- **Context menu** — right-click the photo: save JPG, rotate 90°, copy path, show in Explorer, move to Recycle Bin.
- **Order & folders** — format filter and sorting, recent/favorite folders, folder auto-refresh and `F5`.
- **EXIF panel** — camera, date, exposure, lens, color profile, container frame count; localized labels, formatting, copy properties, search and Main-only mode.
- **Diagnostics** — export a report from About (version, OS, WebView2, Health, cache sizes) and optional error log in `.cache/heiclens.log`.
- **Save as JPG** — export the current frame via the system dialog.
- **Settings** — JPEG quality, cache limit, purge on exit, follow-system theme, slideshow interval.
- **Themes & languages** — dark / light / system, RU / EN on the fly.
- **Instant cache** — SQLite + JPG + thumbnails next to the app; re-open without conversion.

## Formats

| Input | Output |
|---|---|
| `.heic` / `.heif` (iPhone), `.avif`, `.webp` | viewing; "Save as JPG" |

## Hotkeys

| Keys | Action |
|---|---|
| `← / → / Backspace` | wrap-around navigation |
| `Space` | next frame; pauses slideshow |
| `Home / End` | first / last frame |
| `1 / 0` | 100% / fit |
| wheel / drag / dblclick | zoom at cursor / pan / 1:1 ↔ fit |
| `F` / `V` | fullscreen / strip mode |
| `PageUp / PageDown`, `[` / `]` | previous / next container frame |
| `R` / `F5` | rotate 90° / refresh folder |
| `Esc` | close toast and EXIF panel |

## Settings

- JPEG quality (default **80**); changing quality clears the cache so stale JPGs are never served.
- Cache limit in MB (default **100**, `0` = unlimited).
- Clear cache on exit (default **on**).
- Theme: follow system / dark / light.
- Slideshow interval in seconds (default **3**).

## Cache & privacy

- Cache lives in `.cache` next to `HEICLens.exe`: `heiclens.db` (SQLite) + converted JPGs + `*_thumb.jpg` thumbnails.
- The WebView2 profile (theme, language, strip mode) lives in `.cache\webview` — fully portable, no traces in `%APPDATA%`.
- With purge-on-exit enabled, JPGs are removed on close; thumbnails survive (names embed mtime, so they can't go stale) — the strip is instant from the second session.
- Thumbnails and previews count toward the cache limit and are evicted by TTL (7 days) / LRU; the limit is enforced right after conversion. Entries older than 7 days and over-limit entries are trimmed automatically.
- Optional error log (off by default) is written to `.cache/heiclens.log` and rotated at >512 KB.
- No telemetry. The only network request is the GitHub update check.

## Known limitations

- **Windows x64** only (10 1809+ / 11); ARM64, Linux and macOS are not supported.
- Requires **WebView2 Evergreen Runtime** (usually already present).
- Unless signing secrets are configured, builds are not Authenticode-signed: SmartScreen may warn; verify integrity with `SHA256SUMS.txt`, the built-in **build provenance attestation** and **SPDX SBOM**. Optional signing is enabled via repository secrets `WIN_CERT_PFX_BASE64`/`WIN_CERT_PASSWORD`.
- The portable engine is trimmed to `magick.exe` + configs: only HEIC/HEIF/AVIF/WEBP are opened; other formats (PNG/TIFF/RAW etc.) are intentionally unsupported.
- Single-instance app; folders are listed flat, without recursion.
- Rotation, saving and deletion apply to the selected frame; Live Photo video opens in the system player.

## Requirements

- Windows 10 1809+ / Windows 11, x64.
- WebView2 Evergreen Runtime (present on Windows 11 and updated Windows 10; otherwise install Evergreen from Microsoft).

## Release verification

- `SHA256SUMS.txt` in a release covers the archive and the SBOM (`HEICLens-v<version>-win-x64.spdx.json`).
- Build provenance: `gh attestation verify HEICLens-v<version>-win-x64.zip -R asmadeusx/HEICLens`.
- SPDX JSON SBOM (Syft) is attached to every release.
- Optional Authenticode signing: when repository secrets `WIN_CERT_PFX_BASE64`/`WIN_CERT_PASSWORD` are set, Release signs `HEICLens.exe` and `magick.exe` via `signtool`; otherwise binaries are unsigned.

## Quick start

1. Download the `win-x64` archive from [Releases](https://github.com/asmadeusx/HEICLens/releases/latest).
2. Unzip anywhere.
3. Run `HEICLens.exe` and drop a `.heic` (or a folder) into the window, or use "Open file…".

## Build from source

Requires [Go](https://go.dev/), [Wails v2](https://wails.io/), [Node.js](https://nodejs.org/) (frontend only), [7-Zip](https://www.7-zip.org/).

```powershell
go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.2
cd frontend && npm ci && npm test && npm run build && cd ..
node scripts/check-i18n.mjs
./scripts/get-magick.ps1          # portable ImageMagick into build/bin/magick
./scripts/trim-magick.ps1         # optional: strip unused delegates
wails build -platform windows/amd64
gofmt -l . && go vet ./... && go test ./...   # format, vet and unit tests
# integration (needs magick + fixture):
$env:HEICLENS_MAGICK = "$PWD\build\bin\magick\magick.exe"
$env:HEICLENS_TEST_HEIC = "$PWD\testdata\sample.heic"
go test -tags integration ./...
```

## Size & engine — honestly

The archive is **~19 MB** (down from ~110 MB): only `magick.exe` (~32 MB on disk) plus configs/licenses remain in `magick/`; 7 identical unused executables from the portable ImageMagick build (`compare/composite/conjure/identify/mogrify/montage/stream`) and `ChangeLog.md` are removed by `scripts/trim-magick.ps1`. We deliberately chose correctness (P3→sRGB color, orientation, AVIF via libheif) over size; after packaging optimization the `heif-convert` (~10 MB) engine swap was re-evaluated and found not worthwhile (~5–10 MB extra savings vs large rewrite and risk to WebP/multi-frame/color) — revisit only if <10–15 MB, ARM64 or cross-platform is needed.

## Licenses & credits

- Project license — see [LICENSE](LICENSE).
- ImageMagick — ImageMagick License; libheif / libde265 — LGPL; libaom / dav1d / libwebp — BSD; lcms — MIT. Texts ship in `build/bin/magick/LICENSE.txt` and `NOTICE.txt` inside the archive.
- App icon: "Images pictures photos" — Laura Reen, CC BY 4.0.
- Contributing: [CONTRIBUTING.md](CONTRIBUTING.md) · Security: [SECURITY.md](SECURITY.md).

## Troubleshooting

- **Won't start / white screen** — install the WebView2 Evergreen Runtime.
- **SmartScreen warning** — the file was downloaded from the internet; "More info" → "Run anyway" (no code signing).
- **Reset settings & cache** — close the app and delete the `.cache` folder next to the exe.
- **Colors look different** — conversion targets sRGB; on wide-gamut displays hues may differ from the original P3.