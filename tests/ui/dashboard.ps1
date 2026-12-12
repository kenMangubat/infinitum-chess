$ErrorActionPreference = "Stop"
$root = Join-Path $PSScriptRoot "../.."
$html = Get-Content -Raw (Join-Path $root "index.html")
$styles = Join-Path $root "src/ui/styles"
$css = Get-Content -Raw (Join-Path $styles "dashboard.css")
foreach ($match in [regex]::Matches($html, '(?:href|src)="([^"]+)"')) {
    $target = $match.Groups[1].Value
    if ($target.StartsWith("#")) {
        if (!$html.Contains('id="' + $target.Substring(1) + '"')) { throw "Missing icon $target" }
    }
    elseif (!(Test-Path -LiteralPath (Join-Path $root $target))) { throw "Missing file $target" }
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

$main = [regex]::Match($html, '(?s)<main\b.*?</main>').Value
if (!$main.Contains('src="assets/hero-scene.png"')) { throw "Missing dashboard hero" }
if ($html.Contains('<header') -or !$main.Contains('class="brand" src="assets/infinitumlogo.png"')) {
    throw "Expected the logo directly on the hero without a separate header"
}
foreach ($mode in 'setup', 'analysis') {
    $target = 'data-open="' + $mode + '"'
    if (!$main.Contains($target) -or [regex]::Matches($html, $target).Count -ne 1) {
        throw "Expected a single $mode control in the dashboard hero"
    }
}
Write-Output "Dashboard hero and mode checks passed"

$workspace = [regex]::Match($css, '(?s)#preview\.analysis\[open\]\s*\{([^}]+)\}').Groups[1].Value
foreach ($rule in 'width: 100%;', 'height: 100dvh;', 'max-width: none;', 'max-height: none;') {
    if (!$workspace.Contains($rule)) { throw "Missing full-window analysis style $rule" }
}
if (!$html.Contains('class="preview-controls"') -or !$html.Contains('data-flip')) {
    throw "Missing board controls"
}
$notation = [regex]::Match($html, '(?s)<div class="notation">.*?</section>').Value
if (!$notation.Contains('id="moves"') -or $notation -match '<input|move-status|Manual entry') {
    throw "Expected a move list without entry controls or instructions"
}
$steps = [regex]::Matches($html, 'data-step="(\w+)"') | ForEach-Object { $_.Groups[1].Value }
if (($steps -join ' ') -ne 'first previous next last') { throw "Move navigation mismatch" }
if ($html -notmatch '(?s)<details class="board-settings">.*?data-flip.*?</details>') {
    throw "Missing board settings menu"
}
if ([regex]::Match($html, '(?s)<details class="board-settings">.*?</details>').Value -match 'draw|agreement') {
    throw "Draw actions belong in bot games only"
}
if ($html -notmatch '(?s)class="board-frame".*id="evaluation".*class="board"' -or
    $html -notmatch '(?s)id="analysis-engine".*id="engine-toggle".*id="engine-score".*id="engine-depth".*id="engine-line"') {
    throw "Analysis Board is missing its evaluation bar or engine controls"
}
if ($html -notmatch '(?s)dist/infinitum.js.*src/rules/board.js.*src/rules/movement.js.*src/engine/analysis.js.*src/ui/dashboard.js') {
    throw "Expected shared rules and analysis bridge to load before dashboard handlers"
}
Write-Output "Analysis workspace and engine layout checks passed"

$ui = Get-Content -Raw (Join-Path $root "src/ui/dashboard.js")
if (!$ui.Contains('variations?.slice(0, options.lines)') -or
    !$ui.Contains('engineLines[i].move') -or !$ui.Contains('variationEl.title = engineLines.map(')) {
    throw "Board arrows and continuation text must use the same selected engine lines"
}
if (!$ui.Contains('if (analysis) flipped = player === "Black"') -or !$ui.Contains('if (target === "analysis") return openPreview(true)')) {
    throw "Analysis must open White-side up independently of the bot setup"
}
foreach ($id in "game-confirm", "keep-playing", "confirm-action", "offer-draw", "resign") {
    if (!$html.Contains('id="' + $id + '"') -or !$ui.Contains('querySelector("#' + $id + '")')) {
        throw "Missing game control $id"
    }
}
if ($notation -notmatch '(?s)id="moves".*id="game-actions".*class="navigation"') {
    throw "Draw and Resign should sit between the move list and navigation"
}
if ($html -notmatch '(?s)class="board-frame">\s*<div id="clocks".*data-clock="White".*data-clock="Black"' -or
    !$ui.Contains('clock.classList.toggle("bottom", clock.dataset.clock === bottom)')) {
    throw "Both player clocks should follow the board orientation"
}
Write-Output "Board orientation and bot control wiring checks passed"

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
}
else { throw "Loading screen missing or dismissible" }
if (!$intro.Contains('intro.oncancel = event => event.preventDefault()')) {
    throw "Escape must not dismiss the loading screen"
}
if (!$intro.Contains('window.addEventListener("load"') -or
    ($intro -replace 'await loaded;\s*intro\.close\(\)', '') -match 'intro\.close\(\)') {
    throw "Dashboard must wait for page load"
}
Write-Output "Loading screen checks passed"

foreach ($piece in 'P', 'R', 'N', 'B', 'Q', 'K') {
    foreach ($side in 'w', 'b') {
        $symbol = if ($side -eq 'w') { $piece } else { $piece.ToLowerInvariant() }
        $name = "$side$piece.svg"
        $mapping = '[data-piece="' + $symbol + '"] { --piece: url(../../../assets/pieces/' + $name + ')'
        if (!$css.Contains($mapping)) { throw "Missing piece mapping for $symbol" }
        [xml]$image = Get-Content -Raw (Join-Path $root "assets/pieces/$name")
        if ($image.svg.viewBox -ne '0 0 45 45') { throw "Unexpected artwork scale in $name" }
    }
}
[xml]$wizards = Get-Content -Raw (Join-Path $root "assets/pieces/infinitum.svg")
if ($wizards.svg.viewBox -ne '0 0 45 90' -or ($wizards.svg.use.fill -join ' ') -ne '#fff #000') {
    throw "Expected White and Black Wizards stacked at the same scale as other pieces"
}
Write-Output "Cburnett and Wizard artwork checks passed"
