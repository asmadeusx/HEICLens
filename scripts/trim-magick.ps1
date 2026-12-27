# Оставляет в portable-бандле ImageMagick только нужное для просмотра HEIC/HEIF/AVIF/WEBP -> JPEG.
# Portable-архив ImageMagick содержит 8 одинаковых exe (compare/composite/conjure/identify/magick/mogrify/montage/stream);
# приложению нужен только magick.exe. Каждое удаление проверяется smoke-конвертацией; при поломке файл возвращается.
param(
  [string]$Dir = (Join-Path $PSScriptRoot '..\build\bin\magick')
)
$ErrorActionPreference = 'Stop'
$Dir = (Resolve-Path $Dir).Path
$magick = Join-Path $Dir 'magick.exe'
if (-not (Test-Path $magick)) { throw "magick.exe not found in $Dir" }

# Тестовый HEIC: боевой локальный или скачанный фикстур.
$fixture = Get-ChildItem (Join-Path $PSScriptRoot '..\testdata\local') -Filter '*.HEIC' -ErrorAction SilentlyContinue |
  Select-Object -First 1
if (-not $fixture) {
  & (Join-Path $PSScriptRoot 'get-fixture.ps1')
  $fixture = Get-Item (Join-Path $PSScriptRoot '..\testdata\sample.heic')
}
$src = $fixture.FullName
$out = Join-Path $env:TEMP 'heiclens-trim-smoke.jpg'

function Test-Bundle {
  if (Test-Path $out) { Remove-Item $out -Force }
  & $magick "$src[0]" -quality 92 $out 2>$null
  if ($LASTEXITCODE -ne 0) { return $false }
  return (Test-Path $out) -and ((Get-Item $out).Length -gt 0)
}

if (-not (Test-Bundle)) { throw 'bundle broken before trim' }

$before = (Get-ChildItem $Dir -Recurse -File | Measure-Object Length -Sum).Sum
$removed = @()

function Remove-TrimCandidate {
  param([string]$Path, [string]$Label)
  $bak = "$Path.trimbak"
  Move-Item $Path $bak
  if (Test-Bundle) {
    Remove-Item $bak -Force
    $script:removed += $Label
  } else {
    Move-Item $bak $Path -Force
  }
}

# 1. Лишние exe в корне portable-сборки (нужен только magick.exe).
Get-ChildItem $Dir -File -Filter '*.exe' | Where-Object { $_.Name -ne 'magick.exe' } | ForEach-Object {
  Remove-TrimCandidate $_.FullName $_.Name
}

# 2. Модульная DLL-сборка (если она используется): оставляем кодеки HEIC/HEIF/AVIF/WEBP/JPEG.
#    НЕ трогаем webp/sharpyuv/lqr — это first-class формат и его зависимости.
$patterns = @(
  'cairo', 'pango', 'harfbuzz', 'freetype', 'fontconfig', 'fribidi', 'pixman',
  'gdk_pixbuf', 'glib', 'gmodule', 'gobject', 'gio', 'intl', 'iconv', 'ffi',
  'pcre2', 'expat', 'rsvg', 'tiff', 'raw', 'jxl', 'hwy', 'brotli',
  'openexr', 'imath', 'iex',
  'xml2', 'zip', 'bz2', 'lzma', 'zstd', 'zlib', 'png'
)
$keep = 'heic|heif|avif|webp|jpeg|jpg|sharpyuv|lqr'
$candidates = Get-ChildItem $Dir -Recurse -File | Where-Object {
  $n = $_.Name.ToLower()
  if ($n -like 'magick*' -or $_.Extension -eq '.exe') { return $false }
  if ($_.DirectoryName -match 'modules') { return $n -notmatch $keep }
  return @($patterns | Where-Object { $n -like "*$_*" }).Count -gt 0
}
foreach ($f in $candidates) {
  Remove-TrimCandidate $f.FullName $f.Name
}

# 3. Каталоги и артефакты сборки, не нужные в рантайме (лицензии-тексты НЕ трогаем).
foreach ($d in @('fonts', 'share', 'include', 'pkgconfig', 'www', 'doc', 'docs', 'images')) {
  $p = Join-Path $Dir $d
  if (Test-Path $p) { Remove-Item $p -Recurse -Force; $removed += "$d/" }
}
$changeLog = Join-Path $Dir 'ChangeLog.md'
if (Test-Path $changeLog) { Remove-Item $changeLog -Force; $removed += 'ChangeLog.md' }
Get-ChildItem $Dir -Recurse -File -Include '*.pdb', '*.lib', '*.exp', '*.ilk', '*.map' |
  ForEach-Object { Remove-Item $_.FullName -Force; $removed += $_.Name }

if (-not (Test-Bundle)) { throw 'bundle broken after trim' }

$after = (Get-ChildItem $Dir -Recurse -File | Measure-Object Length -Sum).Sum
Write-Host ("Removed {0} items; size {1:N1} MB -> {2:N1} MB" -f $removed.Count, ($before / 1MB), ($after / 1MB))
$removed | ForEach-Object { Write-Host "  - $_" }
