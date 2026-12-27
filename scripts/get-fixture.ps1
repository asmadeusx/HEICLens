param(
    [string]$Dest = "$PSScriptRoot\..\testdata\sample.heic",
    [string]$Sha256 = '335699d7ba7b4b4581aed0d995aefa57ef1e6771b66595719768cd313fa2430c'
)
$ErrorActionPreference = 'Stop'

# Фикстур test-only: скачивается в CI, в репозитории не хранится и не редистрибутируется.
$urls = @(
    'https://raw.githubusercontent.com/tigranbs/test-heic-images/master/image1.heic',
    'https://github.com/tigranbs/test-heic-images/raw/master/image1.heic'
)

function Test-Fixture {
    param([string]$Path)
    if (-not (Test-Path $Path)) { return $false }
    if ((Get-Item $Path).Length -lt 16) { return $false }
    $b = [System.IO.File]::ReadAllBytes($Path)
    $brand = [System.Text.Encoding]::ASCII.GetString($b, 4, 8)
    if ($brand -notlike 'ftyp*') { return $false }
    $hash = (Get-FileHash $Path -Algorithm SHA256).Hash.ToLower()
    return $hash -eq $Sha256.ToLower()
}

if (Test-Fixture $Dest) { exit 0 }

# git не чекаутит пустые каталоги: после git rm --cached testdata/ может отсутствовать
New-Item -ItemType Directory -Force -Path (Split-Path $Dest -Parent) | Out-Null

$lastErr = $null
foreach ($attempt in 1..5) {
    foreach ($url in $urls) {
        $tmp = "$Dest.download"
        try {
            if (Test-Path $tmp) { Remove-Item $tmp -Force }
            Invoke-WebRequest $url -OutFile $tmp -UseBasicParsing -TimeoutSec 30
            if (Test-Fixture $tmp) {
                Move-Item $tmp $Dest -Force
                $size = (Get-Item $Dest).Length
                Write-Host "Fixture ready: $Dest ($size bytes)"
                exit 0
            }
            $lastErr = "Downloaded file failed HEIF/SHA-256 validation (from $url)"
        } catch {
            $lastErr = $_.Exception.Message
        }
    }
    if ($attempt -lt 5) { Start-Sleep -Seconds (2 * $attempt) }
}

if (Test-Path "$Dest.download") { Remove-Item "$Dest.download" -Force -ErrorAction SilentlyContinue }
throw "Failed to download HEIC fixture: $lastErr"
