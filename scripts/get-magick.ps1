param(
    [string]$MagickVersion = '7.1.2-38',
    [string]$Dest = "$PSScriptRoot\..\build\bin\magick"
)
$ErrorActionPreference = 'Stop'
$url = "https://github.com/ImageMagick/ImageMagick/releases/download/$MagickVersion/ImageMagick-$MagickVersion-portable-Q16-HDRI-x64.7z"
$tmp = Join-Path $env:TEMP "magick-$MagickVersion.7z"
Invoke-WebRequest $url -OutFile $tmp -UseBasicParsing
$7z = (Get-Command 7z -ErrorAction SilentlyContinue).Source
if (-not $7z) { $7z = "$env:ProgramFiles\7-Zip\7z.exe" }
New-Item -ItemType Directory -Force -Path $Dest | Out-Null
& $7z x -y "-o$Dest" $tmp | Out-Null
& "$Dest\magick.exe" -version
& (Join-Path $PSScriptRoot 'trim-magick.ps1')