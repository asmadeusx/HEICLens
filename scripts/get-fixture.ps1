param(
    [string]$Dest = "$PSScriptRoot\..\testdata\sample.heic"
)
$ErrorActionPreference = 'Stop'

# Фикстур test-only: скачивается в CI, в репозитории не хранится и не редистрибутируется.
$url = 'https://github.com/tigranbs/test-heic-images/raw/master/image1.heic'

if ((Test-Path $Dest) -and (Get-Item $Dest).Length -gt 0) { exit 0 }

# git не чекаутит пустые каталоги: после git rm --cached testdata/ может отсутствовать
New-Item -ItemType Directory -Force -Path (Split-Path $Dest -Parent) | Out-Null
Invoke-WebRequest $url -OutFile $Dest -UseBasicParsing
$b = [System.IO.File]::ReadAllBytes($Dest)
$brand = [System.Text.Encoding]::ASCII.GetString($b, 4, 8)
if ($brand -notlike 'ftyp*') { throw "Downloaded file is not HEIF (brand: $brand)" }
Write-Host "Fixture ready: $Dest ($($b.Length) bytes)"