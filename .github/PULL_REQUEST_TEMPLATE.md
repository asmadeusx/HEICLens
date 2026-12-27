## Что изменилось

<!-- Кратко опишите изменение и мотивацию -->

## Как проверено

- [ ] `go vet ./...` и `go test ./...`
- [ ] `gofmt -l .` пуст
- [ ] `npm ci && npm test && npx tsc --noEmit && npm run build` в `frontend/`
- [ ] `node scripts/check-i18n.mjs`
- [ ] `./scripts/bump-version.ps1 -Check`
- [ ] Интеграционные тесты (если затронут движок/кэш)

## Чеклист

- [ ] Обновлён `CHANGELOG.md` (при необходимости версия через `bump-version.ps1`)
- [ ] Обновлены README/лендинг/словари RU+EN (если менялся UI/поведение)
- [ ] Нет артефактов сборки/личных файлов в diff
