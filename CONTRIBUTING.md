# Contributing / Участие

Спасибо, что хотите помочь HEICLens!

## Требования

- Go (версия из `go.mod`), Node.js 22+, Wails v2 CLI (`v2.17.2`), 7-Zip (для `scripts/get-magick.ps1`).
- Windows 10 1809+ / 11 x64 (приложение ориентировано на Windows).

## Локальная проверка

```powershell
cd frontend
npm ci
npm test
npx tsc --noEmit
npm run build
cd ..
go vet ./...
go test ./...
./scripts/bump-version.ps1 -Check
./scripts/test-bump-version.ps1
node scripts/check-i18n.mjs
node scripts/test-landing.mjs
node scripts/test-dependabot-auto-merge.mjs
```

Интеграционные тесты (нужны ImageMagick и фикстуры):

```powershell
./scripts/get-magick.ps1
./scripts/get-fixture.ps1
$env:HEICLENS_MAGICK = "$PWD\build\bin\magick\magick.exe"
$env:HEICLENS_TEST_HEIC = "$PWD\testdata\sample.heic"
go test -tags integration ./...
```

## Правила

- Держите изменения сфокусированными; сопровождайте исправления тестами.
- Обновляйте `CHANGELOG.md` (раздел текущей/новой версии) и при необходимости README RU/EN и лендинг (`docs/`).
- Версия меняется только через `VERSION`/`scripts/bump-version.ps1` (SemVer); все места версии должны совпадать.
- Строки интерфейса должны быть в обоих языках (`frontend/src/i18n.ts`, `docs/assets/js/i18n.js`) — проверяйте `node scripts/check-i18n.mjs`.
- Не коммитьте `testdata/local/`, `testdata/sample.*`, `build/bin/`, `.cache/`, `frontend/dist/`.
- Перед PR убедитесь, что CI зелёный (vet, тесты, gofmt, tsc, vitest, i18n, сборка, интеграционный smoke).

## Коммиты и PR

- Короткий императивный заголовок (`fix:`, `feat:`, `docs:`, `ci:`, `chore:`).
- Один PR — одна тема; опишите мотивацию и способ проверки.
