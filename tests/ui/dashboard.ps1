$ErrorActionPreference = "Stop"
$root = Join-Path $PSScriptRoot "../.."
$html = Get-Content -Raw (Join-Path $root "index.html")
$styles = Join-Path $root "src/ui/styles"
$css = Get-Content -Raw (Join-Path $styles "dashboard.css")
foreach ($match in [regex]::Matches($html, '(?:href|src)="([^"]+)"')) {
    $target = $match.Groups[1].Value.Split('?')[0]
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
$setupActions = [regex]::Match($html, '(?s)<div class="actions setup-actions">(.*?)</div>').Groups[1].Value
if ([regex]::Matches($setupActions, '<button').Count -ne 1 -or !$setupActions.Contains('id="bot-start"') -or
    $css -notmatch '#setup \.setup-actions button\s*\{[^}]*width: 100%' -or
    $ui.Contains('querySelector("#apply")') -or $css -match '#setup \.setup-actions\s*\{[^}]*(display: grid|grid-template-columns)') {
    throw "Expected Start game as the only full-width setup action"
}
$iconVersion = (Get-FileHash (Join-Path $root "assets/icons/wizard.png")).Hash.Substring(0, 8)
if (!$html.Contains('<title>Infinitum</title>') -or
    $html -notmatch ('<link rel="icon" [^>]*href="assets/icons/wizard\.png\?v=' + $iconVersion + '"') -or
    !$ui.Contains('document.title = human ? "Play" : "Analysis"') -or
    $ui -notmatch 'preview\.onclose = \(\) => \{\s*document\.title = dashboardTitle;') {
    throw "Expected the wizard tab icon and mode titles with dashboard title restored on close"
}
Write-Output "Tab icon and title checks passed"
if (!$ui.Contains('variations?.slice(0, options.lines)') -or
    !$ui.Contains('engineLines[i].move') -or !$ui.Contains('variationEl.title = engineLines.map(')) {
    throw "Board arrows and continuation text must use the same selected engine lines"
}
if (!$ui.Contains('flipped = player === "Black"') -or !$ui.Contains('if (target === "analysis") return openBoard()')) {
    throw "Analysis must open White-side up independently of the bot setup"
}
if (!$html.Contains('id="interactive-lessons"') -or
    $ui -notmatch '(?s)querySelector\("#interactive-lessons"\)\.onclick = \(\) => \{\s*study\.close\(\);\s*openBoard\(\);') {
    throw "Expected Interactive Lessons to close Study and open the Analysis Board"
}
foreach ($id in "game-confirm", "keep-playing", "confirm-action", "offer-draw", "resign", "game-result", "play-again", "rematch", "analyze-game", "choose-bot", "review-game") {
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
if ($intro -notmatch 'const orbMs = 5000;' -or $intro -notmatch 'const logoMs = (\d+);') {
    throw "Expected a five-second orb followed by a timed logo"
}
if ([int]$Matches[1] -lt 2000 -or [int]$Matches[1] -gt 3000) { throw "Expected a 7 to 8 second minimum intro" }
if ($intro -notmatch '(?s)await wait\(orbMs\);\s*intro\.classList\.add\("loading"\);\s*await logoReady;\s*await wait\(logoMs\);.*?await loaded;\s*intro\.close\(\);\s*canvas.width = 0;\s*intro\.classList\.remove' -or
    !$html.Contains('class="intro-rim"') -or $css -notmatch 'animation: rim-spin [\d.]+s linear infinite') {
    throw "The logo rim must keep spinning until both the minimum logo time and page load finish"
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

$cues = 'capture', 'castle', 'checkmate', 'game_end', 'game_start', 'move_opponent', 'move_self', 'promote', 'stalemate'
foreach ($cue in $cues) {
    $wav = Join-Path $root "assets/sounds/$cue.wav"
    if (!(Test-Path -LiteralPath $wav)) { throw "Missing sound file assets/sounds/$cue.wav" }
    $bytes = [System.IO.File]::ReadAllBytes($wav)
    if ($bytes.Length -le 44 -or
        [System.Text.Encoding]::ASCII.GetString($bytes, 0, 4) -ne 'RIFF' -or
        [System.Text.Encoding]::ASCII.GetString($bytes, 8, 4) -ne 'WAVE') {
        throw "Invalid WAV sound file assets/sounds/$cue.wav"
    }
    if (!$ui.Contains('"' + $cue + '"')) { throw "Sound cue $cue is not wired in src/ui/dashboard.js" }
}
if ($ui -notmatch '(?s)function moveSound\(move, mover\).*King captured.*Stalemate.*game_end.*move\.promotion.*move\.castle.*move\.capture.*move_opponent.*move_self' -or
    $ui.Contains('return "check"') -or $ui.Contains('classList.add("in-check")') -or
    !$ui.Contains('gameAudio.src = "assets/sounds/" + cue + ".wav"') -or
    !$ui.Contains('playSound("game_start")') -or
    !$ui.Contains('playSound("game_end")') -or
    !$ui.Contains('moveEffects.get(line.current)') -or
    !$ui.Contains('gameAudio.pause()')) {
    throw "Board audio playback wiring or OTB no-check-warning check failed"
}
if ($ui -notmatch '(?s)function moveOptions\(from, to\).*move\.castle && move\.rookFrom === to' -or
    !$ui.Contains('if (move.castle) targets.add(move.rookFrom);')) {
    throw "Expected castling onto the friendly rook square to highlight and resolve"
}
if (!$ui.Contains('if (human && line.current.result) showGameResult(')) {
    throw "Expected computer game endings to open the game result dialog"
}
if ($css -notmatch '(?s)#preview\.bot-game #moves \{ display: none \}' -or
    !$html.Contains('viewport-fit=cover')) {
    throw "Expected Lichess-style mobile portrait Play view with iOS safe-area support"
}
if ($ui -notmatch '(?s)querySelector\("#choose-bot"\)\.onclick = \(\) => \{\s*gameResult\.close\(\);\s*preview\.close\(\);\s*setup\.showModal\(\);') {
    throw "Expected Choose another bot to close the finished game before opening setup"
}
foreach ($cls in '.board .premove-queued', '.board .premove-next', '.board .premove-cancel', '.board button.premove-target::after') {
    if (!$css.Contains($cls)) { throw "Missing premove style $cls" }
}
if (!$ui.Contains('resolvePremove(line.legal, next)') -or !$ui.Contains('premoveBoard(line.current, premoveQueue, human)')) {
    throw "Missing premove queue and legality resolution wiring in dashboard.js"
}
$settingsTabs = [regex]::Matches($html, 'data-settings-tab="(\w+)"') | ForEach-Object { $_.Groups[1].Value }
if (($settingsTabs -join ' ') -ne 'board gameplay') {
    throw "Expected Settings to contain only Board & Pieces and Gameplay tabs"
}
foreach ($id in 'settings', 'panel-board', 'panel-gameplay', 'board-themes', 'theme-preview', 'settings-save', 'settings-cancel', 'set-auto-queen', 'set-castle-method', 'set-move-method') {
    if (!$html.Contains('id="' + $id + '"')) { throw "Missing settings element $id" }
}
foreach ($id in 'copy-result-pgn', 'result-matchup', 'result-stats', 'game-review', 'review-progress', 'review-summary', 'review-move-note', 'review-note-icon', 'review-note-text') {
    if (!$html.Contains('id="' + $id + '"')) { throw "Missing game review / result element $id" }
}
foreach ($icon in 'brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'miss', 'blunder', 'forced') {
    $svgFile = Join-Path $root "assets/icons/classifications/$icon.svg"
    if (!(Test-Path -LiteralPath $svgFile)) { throw "Missing classification icon assets/icons/classifications/$icon.svg" }
    [xml]$parsed = Get-Content -Raw $svgFile
    if ($parsed.svg.viewBox -ne '0 0 64 64') { throw "Unexpected viewBox in $icon.svg" }
    if (!$css.Contains('[data-review="' + $icon + '"]')) { throw "Missing CSS review icon mapping for $icon" }
}
Write-Output "Board sound asset, premove, settings, review icons, and wiring checks passed"
