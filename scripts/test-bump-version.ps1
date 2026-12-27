$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("heiclens-bump-test-" + [guid]::NewGuid().ToString('N'))
try {
    New-Item -ItemType Directory -Force -Path (Join-Path $tmp 'scripts'), (Join-Path $tmp 'frontend'), (Join-Path $tmp 'docs') | Out-Null
    Copy-Item (Join-Path $root 'VERSION'), (Join-Path $root 'wails.json'), (Join-Path $root 'CHANGELOG.md') $tmp
    Copy-Item (Join-Path $root 'frontend\package.json'), (Join-Path $root 'frontend\package-lock.json') (Join-Path $tmp 'frontend')
    Copy-Item (Join-Path $root 'docs\version.json') (Join-Path $tmp 'docs')
    Copy-Item (Join-Path $root 'scripts\bump-version.ps1') (Join-Path $tmp 'scripts')

    $target = '9.8.7'
    & (Join-Path $tmp 'scripts\bump-version.ps1') $target

    if ((Get-Content (Join-Path $tmp 'VERSION') -Raw).Trim() -ne $target) { throw 'VERSION not updated' }
    if ((Get-Content (Join-Path $tmp 'wails.json') -Raw | ConvertFrom-Json).info.productVersion -ne $target) { throw 'wails.json not updated' }
    if ((Get-Content (Join-Path $tmp 'frontend\package.json') -Raw | ConvertFrom-Json).version -ne $target) { throw 'package.json not updated' }
    if ((Get-Content (Join-Path $tmp 'docs\version.json') -Raw | ConvertFrom-Json).version -ne $target) { throw 'docs/version.json not updated' }
    $lock = Get-Content (Join-Path $tmp 'frontend\package-lock.json') -Raw
    $changes = [regex]::Matches($lock, ('"version":\s*"' + [regex]::Escape($target) + '"')).Count
    if ($changes -lt 2) { throw "package-lock.json not updated (matches=$changes)" }
    if ((Get-Content (Join-Path $tmp 'CHANGELOG.md') -Raw) -notmatch [regex]::Escape("## [$target]")) { throw 'CHANGELOG section missing' }

    foreach ($p in @('VERSION', 'wails.json', 'frontend\package.json', 'frontend\package-lock.json', 'docs\version.json', 'CHANGELOG.md')) {
        $bytes = [System.IO.File]::ReadAllBytes((Join-Path $tmp $p))
        if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) {
            throw "UTF-8 BOM found in $p"
        }
    }
    & (Join-Path $tmp 'scripts\bump-version.ps1') -Check
    Write-Host "OK: bump-version test passed ($target)"
}
finally {
    if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
}
