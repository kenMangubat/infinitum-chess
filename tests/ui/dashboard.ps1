$ErrorActionPreference = "Stop"
$root = Join-Path $PSScriptRoot "../.."
$html = Get-Content -Raw (Join-Path $root "index.html")
$styles = Join-Path $root "src/ui/styles"
$css = Get-Content -Raw (Join-Path $styles "dashboard.css")
foreach ($match in [regex]::Matches($html, '(?:href|src)="([^"]+)"')) {
    $target = $match.Groups[1].Value
    if ($target.StartsWith("#")) {
        if (!$html.Contains('id="' + $target.Substring(1) + '"')) { throw "Missing icon $target" }
    } elseif (!(Test-Path -LiteralPath (Join-Path $root $target))) { throw "Missing file $target" }
}
foreach ($match in [regex]::Matches($css, 'url\(([^)]+)\)')) {
    $file = Join-Path $styles $match.Groups[1].Value
    if (!(Test-Path -LiteralPath $file)) { throw "Missing artwork $file" }
    if ($file.EndsWith(".svg")) { [xml]$svg = Get-Content -Raw $file }
}
foreach ($match in [regex]::Matches($html, 'data-open="(\w+)"')) {
    $name = $match.Groups[1].Value
    if ($name -eq "analysis") { $name = "preview" }
    if (!$html.Contains('<dialog id="' + $name + '"')) { throw "Missing dialog $name" }
}
Write-Output "Dashboard asset, icon and dialog checks passed"

$intro = Get-Content -Raw (Join-Path $root "src/ui/intro.js")
if ($intro -notmatch 'setTimeout\(.*?,\s*(\d+)\)') { throw "Missing intro timeout" }
$duration = [int]$Matches[1]
if ($duration -lt 7000 -or $duration -gt 8000) { throw "Intro should last 7 to 8 seconds" }
if ($css -notmatch 'animation: unveil ([\d.]+)s ([\d.]+)s') { throw "Missing logo reveal" }
if ([math]::Round(([double]$Matches[1] + [double]$Matches[2]) * 1000) -ne $duration) {
    throw "Logo reveal and intro end times differ"
}
Write-Output "Intro timing checks passed"

if ($html -match '(?s)<dialog id="intro" closedby="none"[^>]*>(.*?)</dialog>') {
    if ($Matches[1] -match '<button') { throw "Unexpected loading screen button" }
} else { throw "Loading screen missing or dismissible" }
if (!$intro.Contains('intro.oncancel = event => event.preventDefault()')) {
    throw "Escape must not dismiss the loading screen"
}
if (!$intro.Contains('window.addEventListener("load"') -or
    ($intro -replace 'await loaded;\s*intro\.close\(\)', '') -match 'intro\.close\(\)') {
    throw "Dashboard must wait for page load"
}
Write-Output "Loading screen checks passed"
