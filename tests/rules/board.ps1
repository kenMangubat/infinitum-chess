param([string]$NodePath = "node")
$ErrorActionPreference = "Stop"
$root = Join-Path $PSScriptRoot "../.."
$board = Get-Content -Raw -Encoding utf8 (Join-Path $root "src/rules/board.js")
$reference = Get-Content -Raw -Encoding utf8 (Join-Path $root "docs/rules-reference.md")

# Compare the displayed diagram only. This does not certify a legal game position.
$rows = [regex]::Matches([regex]::Match($board, '(?s)rows: \[.*?\]').Value, '"([.#a-zA-Z]{10})"')
$diagram = [regex]::Matches($reference, '(?m)^ *\d+ +([.#a-zA-Z ]+)\r?$')
if ($rows.Count -ne 10 -or $diagram.Count -ne 10) { throw "Expected ten ranks" }
for ($i = 0; $i -lt 10; $i++) {
    $expected = $diagram[$i].Groups[1].Value.Replace(" ", "")
    if ($rows[$i].Groups[1].Value -cne $expected) { throw "Diagram mismatch on rank $(10-$i)" }
}
$zones = [regex]::Matches($board, '"([a-j]\d+)"') | ForEach-Object { $_.Groups[1].Value }
if ((($zones | Sort-Object) -join ' ') -ne 'e2 e3 e8 e9 f2 f3 f8 f9') { throw "Zone mismatch" }
Write-Output "Board preview matches the reference diagram and highlighted squares"


# UNVERIFIED: Assertions for the experimental profile, not official tournament rules.
$binary = Get-Content -Raw -Encoding utf8 (Join-Path $root "dist/infinitum.js")
$movement = Get-Content -Raw -Encoding utf8 (Join-Path $root "src/rules/movement.js")
$checks = Get-Content -Raw -Encoding utf8 (Join-Path $root "tests/rules/movement.js")
& {
    $OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    (@($binary, $board, $movement, $checks) -join [Environment]::NewLine) | & $NodePath -
}
if ($LASTEXITCODE -ne 0) { throw 'Provisional movement checks failed' }
