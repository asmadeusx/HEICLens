[CmdletBinding(DefaultParameterSetName = 'Explicit')]
param(
    [Parameter(ParameterSetName = 'Explicit', Position = 0)][string]$Version,
    [Parameter(ParameterSetName = 'Bump')][ValidateSet('major','minor','patch')][string]$Part,
    [switch]$Check,
    [switch]$Tag,
    [switch]$Push
)
$ErrorActionPreference = 'Stop'
$root   = Split-Path $PSScriptRoot -Parent
$semver = '^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$'
$vFile  = Join-Path $root 'VERSION'

function Read-Utf8([string]$Path) {
    return [System.IO.File]::ReadAllText($Path, (New-Object System.Text.UTF8Encoding($false)))
}

function Set-Utf8NoBom([string]$Path, [string]$Text) {
    [System.IO.File]::WriteAllText($Path, $Text, (New-Object System.Text.UTF8Encoding($false)))
}

$current = (Read-Utf8 $vFile).Trim()

function Get-Places {
    $w = Read-Utf8 (Join-Path $root 'wails.json') | ConvertFrom-Json
    $p = Read-Utf8 (Join-Path $root 'frontend\package.json') | ConvertFrom-Json
    $lockRaw = Read-Utf8 (Join-Path $root 'frontend\package-lock.json')
    $lockVersion = [regex]::Match($lockRaw, '"version":\s*"([^"]+)"').Groups[1].Value
    $d = Read-Utf8 (Join-Path $root 'docs\version.json') | ConvertFrom-Json
    [ordered]@{
        'wails.json (info.productVersion)' = $w.info.productVersion
        'frontend/package.json'            = $p.version
        'frontend/package-lock.json'       = $lockVersion
        'docs/version.json'                = $d.version
    }
}

if ($Check) {
    if ($current -notmatch $semver) { throw "VERSION '$current' is not valid semver" }
    $bad = @()
    foreach ($kv in (Get-Places).GetEnumerator()) {
        if ($kv.Value -ne $current) { $bad += "$($kv.Key): '$($kv.Value)' != '$current'" }
    }
    if ($bad.Count) { $bad | ForEach-Object { Write-Error $_ }; exit 1 }
    Write-Host "OK: all places match VERSION $current"
    exit 0
}

if ($Part) {
    $c = $current.Split('-')[0].Split('.') | ForEach-Object { [int]$_ }
    switch ($Part) {
        'major' { $c[0]++; $c[1]=0; $c[2]=0 }
        'minor' { $c[1]++; $c[2]=0 }
        'patch' { $c[2]++ }
    }
    $new = "$($c[0]).$($c[1]).$($c[2])"
} else {
    $new = $Version
    if (-not $new -or $new -notmatch $semver) { throw "Usage: bump-version.ps1 0.2.0 | -Part minor [-Tag] [-Push]" }
}

Set-Utf8NoBom $vFile "$new`n"

function Set-JsonField([string]$Path, [string]$Field, [string]$Value, [int]$Count = 1) {
    $raw = Read-Utf8 $Path
    $re = [regex]('("' + [regex]::Escape($Field) + '":\s*")[^"]+(")')
    if (-not $re.IsMatch($raw)) { throw "Field '$Field' not found in $Path" }
    $updated = $re.Replace($raw, ('${1}' + $Value + '${2}'), $Count)
    Set-Utf8NoBom $Path $updated
}

Set-JsonField (Join-Path $root 'wails.json') 'productVersion' $new
Set-JsonField (Join-Path $root 'frontend\package.json') 'version' $new
Set-JsonField (Join-Path $root 'frontend\package-lock.json') 'version' $new 2
Set-JsonField (Join-Path $root 'docs\version.json') 'version' $new
Set-JsonField (Join-Path $root 'docs\version.json') 'date' (Get-Date -Format 'yyyy-MM-dd')

$clPath = Join-Path $root 'CHANGELOG.md'
$cl = Read-Utf8 $clPath
if ($cl -notmatch [regex]::Escape("## [$new]")) {
    $section = "## [$new] - $(Get-Date -Format 'yyyy-MM-dd')`n`n### Added`n- `n`n"
    $idx = $cl.IndexOf("`n## [")
    if ($idx -ge 0) { $cl = $cl.Substring(0, $idx + 1) + $section + $cl.Substring($idx + 1) }
    else            { $cl = $cl.TrimEnd() + "`n`n" + $section }
    Set-Utf8NoBom $clPath $cl
}

Write-Host "Bumped: $current -> $new"

if ($Tag) {
    git -C $root add VERSION wails.json frontend/package.json frontend/package-lock.json docs/version.json CHANGELOG.md
    git -C $root commit -m "chore: bump version to $new"
    git -C $root tag "v$new"
    Write-Host "Tagged v$new"
}
if ($Push) {
    if (-not $Tag) { throw '-Push requires -Tag' }
    git -C $root push
    git -C $root push origin "v$new"
}