# Вычищает из portable-бандла ImageMagick делегаты, не нужные для HEIC/HEIF/AVIF -> JPEG.
# Каждое удаление проверяется smoke-конвертацией; при поломке файл возвращается.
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

# НЕ кандидаты (остаются всегда): magick*, heif, de265, aom, dav1d, yuv, lcms, jpeg.
$patterns = @(
  'cairo', 'pango', 'harfbuzz', 'freetype', 'fontconfig', 'fribidi', 'pixman',
  'gdk_pixbuf', 'glib', 'gmodule', 'gobject', 'gio', 'intl', 'iconv', 'ffi',
  'pcre2', 'expat', 'rsvg', 'tiff', 'raw', 'jxl', 'hwy', 'brotli',
  'openexr', 'imath', 'iex', 'webp', 'sharpyuv', 'lqr',
  'xml2', 'zip', 'bz2', 'lzma', 'zstd', 'zlib', 'png'
)

$before = (Get-ChildItem $Dir -Recurse -File | Measure-Object Length -Sum).Sum
$removed = @()

# Portable-сборка модульная: делегаты вшиты в coder-DLL внутри modules-*/coders|filters.
# Оставляем только heic/heif/avif + jpeg; остальные модули — кандидаты (smoke-откат страхует).
$keep = 'heic|heif|avif|jpeg|jpg'
$candidates = Get-ChildItem $Dir -Recurse -File | Where-Object {
  $n = $_.Name.ToLower()
  if ($n -like 'magick*') { return $false }
  if ($_.DirectoryName -match 'modules') { return $n -notmatch $keep }
  return @($patterns | Where-Object { $n -like "*$_*" }).Count -gt 0
}
foreach ($f in $candidates) {
  $bak = "$($f.FullName).trimbak"
  Move-Item $f.FullName $bak
  if (Test-Bundle) {
    Remove-Item $bak -Force
    $removed += $f.Name
  } else {
    Move-Item $bak $f.FullName -Force   # откат: файл нужен
  }
}

# Каталоги и артефакты сборки, не нужные в рантайме (лицензии-тексты НЕ трогаем).
foreach ($d in @('fonts', 'share', 'include', 'pkgconfig', 'www', 'doc', 'docs', 'images')) {
  $p = Join-Path $Dir $d
  if (Test-Path $p) { Remove-Item $p -Recurse -Force; $removed += "$d/" }
}
Get-ChildItem $Dir -Recurse -File -Include '*.pdb', '*.lib', '*.exp', '*.ilk', '*.map' |
  ForEach-Object { Remove-Item $_.FullName -Force; $removed += $_.Name }

if (-not (Test-Bundle)) { throw 'bundle broken after trim' }

$after = (Get-ChildItem $Dir -Recurse -File | Measure-Object Length -Sum).Sum
Write-Host ("Removed {0} items; size {1:N1} MB -> {2:N1} MB" -f $removed.Count, ($before / 1MB), ($after / 1MB))
$removed | ForEach-Object { Write-Host "  - $_" }