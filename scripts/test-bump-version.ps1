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
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    $changelogBefore = [System.IO.File]::ReadAllText((Join-Path $tmp 'CHANGELOG.md'), $utf8)
    $marker = [string]::new([char[]](0x0424, 0x043E, 0x0440, 0x043C, 0x0430, 0x0442)) + ' ' + [char]0x2014 + ' [Keep a Changelog]'
    if (-not $changelogBefore.Contains($marker)) { throw 'CHANGELOG UTF-8 marker missing before bump' }
    & (Join-Path $tmp 'scripts\bump-version.ps1') $target

    if ((Get-Content (Join-Path $tmp 'VERSION') -Raw).Trim() -ne $target) { throw 'VERSION not updated' }
    $wailsText = [System.IO.File]::ReadAllText((Join-Path $tmp 'wails.json'), $utf8)
    if (($wailsText | ConvertFrom-Json).info.productVersion -ne $target) { throw 'wails.json not updated' }
    $copy = [string]::new([char[]](0x00A9))
    if (-not $wailsText.Contains($copy + ' 2026')) { throw 'wails.json non-ASCII text corrupted' }
    if (-not $wailsText.Contains("  `"productVersion`": `"$target`"")) { throw 'wails.json formatting changed' }
    $pkgText = [System.IO.File]::ReadAllText((Join-Path $tmp 'frontend\package.json'), $utf8)
    if (($pkgText | ConvertFrom-Json).version -ne $target) { throw 'package.json not updated' }
    if (-not $pkgText.Contains("  `"version`": `"$target`"")) { throw 'package.json formatting changed' }
    if (([System.IO.File]::ReadAllText((Join-Path $tmp 'docs\version.json'), $utf8) | ConvertFrom-Json).version -ne $target) { throw 'docs/version.json not updated' }
    $lock = [System.IO.File]::ReadAllText((Join-Path $tmp 'frontend\package-lock.json'), $utf8)
    $changes = [regex]::Matches($lock, ('"version":\s*"' + [regex]::Escape($target) + '"')).Count
    if ($changes -lt 2) { throw "package-lock.json not updated (matches=$changes)" }
    $changelogAfter = [System.IO.File]::ReadAllText((Join-Path $tmp 'CHANGELOG.md'), $utf8)
    if (-not $changelogAfter.Contains("## [$target]")) { throw 'CHANGELOG section missing' }
    if (-not $changelogAfter.Contains($marker)) { throw 'CHANGELOG UTF-8 text was corrupted by bump' }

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
