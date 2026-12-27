# Security Policy

## Поддерживаемые версии

Обновления безопасности выпускаются для последней стабильной версии (текущая — см. `VERSION`/релизы).

## Как сообщить об уязвимости

Пожалуйста, **не открывайте публичный issue** для уязвимостей.
Используйте приватный отчёт через GitHub Security Advisories:

https://github.com/asmadeusx/HEICLens/security/advisories/new

Укажите версию, шаги воспроизведения и потенциальное влияние. Мы постараемся ответить в разумный срок и подготовить исправление.

## Проверка релизов

- Каждый релиз содержит `SHA256SUMS.txt` (архив + SPDX SBOM), `HEICLens-v<версия>-win-x64.spdx.json` и build provenance attestation (`gh attestation verify <zip> -R asmadeusx/HEICLens`).
- Загружаемые при сборке ImageMagick и тестовая HEIC-фикстура проверяются по закреплённым SHA-256 в `scripts/get-magick.ps1` и `scripts/get-fixture.ps1`.
- CI дополнительно запускает `govulncheck ./...` и `staticcheck ./...` (Go) и `npm audit --audit-level=high` (frontend).
- Authenticode-подпись опциональна: включается секретами `WIN_CERT_PFX_BASE64`/`WIN_CERT_PASSWORD`; без них бинарники не подписаны — проверяйте attestation и SHA-256.

## Область и модель угроз

- HEICLens — локальное портативное приложение для Windows; телеметрии и сети, кроме проверки обновлений на GitHub, нет.
- Приложение не загружает и не исполняет удалённый код. Обновления не скачиваются автоматически.
- Кэш и профиль WebView2 располагаются в `.cache` рядом с `HEICLens.exe`; файлы изображений обрабатываются локально.
- Сообщения об ошибках парсинга изображений от ImageMagick/FFmpeg-подобных декодеров не должны раскрывать содержимое файлов в сеть.
