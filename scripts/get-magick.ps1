param(
    [string]$MagickVersion = '7.1.2-38',
    [string]$Dest = "$PSScriptRoot\..\build\bin\magick",
    [string]$Sha256 = '709ceb8d7284812a6f0cf9ab233467271a8e5ed8915cb5383afe91e4fd1da320'
)
$ErrorActionPreference = 'Stop'
$url = "https://github.com/ImageMagick/ImageMagick/releases/download/$MagickVersion/ImageMagick-$MagickVersion-portable-Q16-HDRI-x64.7z"
$tmp = Join-Path $env:TEMP "magick-$MagickVersion.7z"
Invoke-WebRequest $url -OutFile $tmp -UseBasicParsing
$actual = (Get-FileHash $tmp -Algorithm SHA256).Hash.ToLower()
if ($actual -ne $Sha256.ToLower()) {
    Remove-Item $tmp -Force
    throw "SHA-256 mismatch for ImageMagick archive: got $actual, expected $Sha256"
}
Write-Host "ImageMagick archive SHA-256 OK: $actual"
$7z = (Get-Command 7z -ErrorAction SilentlyContinue).Source
if (-not $7z) { $7z = "$env:ProgramFiles\7-Zip\7z.exe" }
New-Item -ItemType Directory -Force -Path $Dest | Out-Null
& $7z x -y "-o$Dest" $tmp | Out-Null
& "$Dest\magick.exe" -version
& (Join-Path $PSScriptRoot 'trim-magick.ps1') -Dir $Dest
