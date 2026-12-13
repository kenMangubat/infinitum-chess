# Chess Infinitum — Architecture & Design Document

**Status** — Local application with a C++20 analysis engine. The original roadmap below includes proposals that have not been implemented. Section 6.3 describes the running engine.

The current dashboard runs directly from `index.html` with local CSS, JavaScript and SVG illustrations. The hero image (`assets/hero-scene.png`) fills the viewport with the logo in the upper left and the two mode controls near the bottom. Play vs Computer lets players choose a side, time control and bot level before starting a game with the full-width Start game button. Analysis Board and Play vs Computer fill the viewport. Controls stack beneath the board in portrait and move beside it in landscape. On short screens, engine settings temporarily replace the continuation text so that navigation stays accessible. Rotating the device resizes the board and realigns the arrows. Both views use the same board renderer and a single centralized Chess Infinitum ruleset in `src/rules/` (C++ movement and adjudication with a JavaScript bridge and move tree) (Check & Checkmate, Wizard King-immunity, friendly Infinitum-zone virtual origins for all pieces with occupied actual square, 1-step pawns with promotion on each file's final playable square, 5 safe castling configurations, and Stalemate / Threefold repetition / 50-move / Insufficient material / Agreement draws). Analysis Board supports short algebraic notation, Lichess-style move sub-lines (variations) with right-click variation management, direct vs. Infinitum-projected move indicators, in-check King highlighting, and board/notation reset on close. Each piece is centered at 96% of the square size. The twelve standard SVGs are the unmodified Cburnett set by Colin M. L. Burnett, copied from the Python chess project. See [artwork credit and GPL-2.0-or-later license](../assets/pieces/COPYING.txt). The custom Wizard pair in `assets/pieces/infinitum.svg` uses the same 45 × 45 drawing scale, with White above Black. Flipping changes the display order and keeps the pieces upright. Side selection affects only the computer game. The Analysis Board shows up to five suggested lines with corresponding arrows, completed depth, node count and a White-relative evaluation. Saved games remain planned.

Analysis opens White-side up independently of the bot setup and board flips. In an active bot game, Draw, Resign, and Close (including Escape) pause play for confirmation. The training bot accepts confirmed draws. Confirmed resignation opts into a local training convention where the other side wins, pending official verification. Both results allow move review. Confirming exit discards the session. During move review, clocks and game actions refer to the latest position. The clocks above and below the board follow their respective sides when flipped. Draw and Resign sit between the move list and navigation.

The loading screen shows the orb for 5 seconds, then the logo with a rotating gold rim for at least 2.5 seconds. The rim continues spinning until the browser load event. Small screens use fewer sparks and a lower canvas resolution. The dashboard stays hidden behind the loader and full-screen boards to reduce rendering work. Reduced-motion users see the static logo only while the page loads. The loader has no skip control and makes no external connection test.

The browser tab shows the gold wizard from the logo. Its title is `Infinitum` on the dashboard and during setup, `Analysis` on the analysis board and `Play` during a computer game.
**Primary References:** [AGENTS.md](../AGENTS.md), [rules-reference.md](./rules-reference.md), [infinitum-boardv1.png](../assets/board/infinitum-boardv1.png)

---

## 1. Intent & Why

Chess Infinitum—invented by Benjamin B. Lim Jr. (Boojie Lim) in Cebu, Philippines—lacks a dedicated digital training and analysis ecosystem comparable to Chess.com or Lichess for standard chess.

This project builds a standalone, browser-local web platform dedicated exclusively to **Chess Infinitum Analysis** and **Play Against Computer**, giving beginners and competitive players a reliable, accurate tool to study positions, explore variations, evaluate moves, and practice against an adjustable engine.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals

- **Rule fidelity first:** Faithfully implement the documented 92-square Chess Infinitum board, 15-piece starting setup, Wizard mechanics, and Infinitum areas from `docs/rules-reference.md` and `assets/board/infinitum-boardv1.png`.
- **Transparent handling of unverified rules:** Isolate every unverified mechanic behind explicit configuration flags (`RulesConfig`), disabled by default and marked `// UNVERIFIED:`, so nothing is silently invented and rules can be locked in as they are officially verified.
- **Single source of truth:** Centralize all game rules in `src/rules/` so both `src/engine/` and `src/ui/` consume the exact same move generator and state validator.
- **Full-featured Analysis Mode:** Interactive 92-square board, legal move indicators, real-time evaluation & eval bar, best move recommendations & arrows, multi-PV variations, search depth/node stats, move history with variation exploration, board/position editor, game review & move classification, and game import/export.
- **Play Against Computer:** Adjustable bot difficulty, play as White or Black, move hints, undo/restart, optional time controls, custom starting positions, and post-game analysis.
- **Polished 2D UI:** Clean, modern, minimalist Chess.com/Lichess-inspired 2D interface that preserves the exact 92-square geometry and gives the Wizard a cohesive piece silhouette.
- **100% local execution:** Runs completely in the browser with no backend server or database required.

### Non-Goals (Strictly Out of Scope)

- Online multiplayer, matchmaking, or WebSockets
- User accounts, authentication, or profiles
- Online rating systems, leaderboards, or tournaments
- Chat or social networking features
- Backend services or external databases

### Anti-Goals (What Would Make This a Failure)

- Applying standard 8×8 FIDE chess assumptions (64 squares, 8 pawns, standard castling, forced FIDE checkmate/draw rules) silently to Chess Infinitum.
- Duplicating rule or move-generation logic inside the engine or UI.
- Freezing the browser UI during engine search (running search on the main thread).
- Cluttered or gimmicky visuals that obscure the 92-square board or Infinitum zones.

---

## 3. Constraints

1. **Governance:** All development must follow [AGENTS.md](../AGENTS.md), including:
   - Single source of truth for rules (`src/rules/`).
   - Existing-file-first discipline (extend existing files rather than creating `v2`/`new` duplicates).
   - Strict root directory management: only `index.html`, `AGENTS.md`, and explicitly approved mandatory tool configs (`package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`) may reside in the root.
   - No installing dependencies or relocating existing reference files (`assets/board/infinitum-boardv1.png`) without explicit user approval.
2. **Provisional rule safety:** Per `AGENTS.md` Section 1, every unverified rule must be behind an explicit configuration flag **disabled by default** with an `// UNVERIFIED:` comment.
3. **Browser-local performance:** Engine search must run in a dedicated Web Worker with clean cancellation whenever the board position changes.

---

## 4. Approaches Considered

| Approach                                                  | Summary                                                                                                                  | Trade-offs                                                                                                                                                                                                                                                                          | Decision                                                          |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| **1. Pure TypeScript + Vite + React + Web Worker Engine** | `src/rules/` in pure TS, imported directly by both `src/ui/` (React) and `src/engine/` (Web Worker). Tested with Vitest. | Zero rule duplication; fastest iteration while unverified rules are still being confirmed; 100% browser-local; clean stateful UI for Analysis Mode. Raw search speed is ~3–5× slower than native WASM, though strong enough for deep tactical analysis and club-to-master bot play. | Superseded by C++20 and JavaScript                                                      |
| **2. Rust/WASM Core + TypeScript UI**                     | Both `rules` and `engine` written in Rust, compiled to WASM for browser execution.                                       | Single source of truth with near-native search speed, but adds Rust/`wasm-pack` toolchain overhead, JS↔WASM boundary plumbing, and slower iteration during active rules verification.                                                                                               | Deferred (possible future engine port once rules are 100% frozen) |
| **3. C++ Fork of Fairy-Stockfish (WASM)**                 | Fork Fairy-Stockfish C++ source to add Infinitum virtual origins, Wizard immunity, and 5 castling configs.               | Highest theoretical playing strength, but **violates `AGENTS.md` Section 3** (duplicates rules in C++ separately from `src/rules/`), brittle as rules change, and heavy Emscripten maintenance.                                                                                     | Rejected                                                          |

---

## 5. Original TypeScript proposal (superseded)

The current build keeps the existing HTML, CSS and JavaScript frontend. The following tree and proposed configuration options in sections 6.1–6.2 are historical design notes. For actual movement and termination behavior see the shared C++ implementation, current tests and rules reference. The current array starts at rank 10 and uses checkmate.

```text
src/
├── rules/              # Pure TS, zero UI/DOM imports — SINGLE SOURCE OF TRUTH
│   ├── types.ts        # Square, Piece, Move, GameState, RulesConfig
│   ├── board.ts        # 10×10 grid, 92-square mask, Infinitum zones, starting position
│   ├── movement.ts     # Conventional piece moves, Wizard movement & immunity, Infinitum virtual origins
│   ├── movegen.ts      # Legal move generation, attack maps, castling, promotion, win/draw checks
│   ├── state.ts        # Immutable/reversible applyMove & undoMove, Zobrist hashing, repetition tracking
│   └── notation.ts     # Infinitum-FEN (10×10 with '#' holes) & JSON/PGN-like game import/export
│
├── engine/             # Pure TS, consumes src/rules/ directly, runs in Web Worker
│   ├── eval.ts         # Material, piece-square tables (92-sq), Wizard & Infinitum zone control heuristics
│   ├── search.ts       # Iterative deepening alpha-beta, quiescence, MVV-LVA/killer ordering, TT, Multi-PV
│   ├── bot.ts          # Difficulty presets (depth/time limits + controlled move-selection noise)
│   ├── review.ts       # Game review & move classification (Best, Good, Inaccuracy, Mistake, Blunder)
│   ├── worker.ts       # Web Worker entry point handling search, stop/cancel, and progress streaming
│   └── client.ts       # Main-thread async bridge managing worker lifecycle & stale-search cancellation
│
├── ui/                 # React + TypeScript UI layer — NO duplicated rule logic
│   ├── App.tsx         # Top-level layout & mode switcher (Analysis Mode / Play vs Computer / Board Editor)
│   ├── board/          # Interactive 10×10 (92-square) board, piece SVGs, drag/click, legal dots, arrows
│   ├── analysis/       # Eval bar, Multi-PV lines, search stats, move tree/variations, game review, import/export
│   ├── play/           # Bot difficulty, side picker, clock, hints, undo/restart, post-game analysis handoff
│   ├── settings/       # Board/piece customization & RulesConfig toggles (clearly labeling unverified rules)
│   └── styles/         # Minimalist CSS variables & responsive layout
│
└── utils/              # Local storage persistence & shared formatting helpers
```

_(Note: Existing empty `css/`, `js/`, and `others/` folders are left untouched until the user approves cleanup.)_

---

## 6. Key Technical Designs

### 6.1. Board & Rules Model (`src/rules/`)

- **Indexing:** 0–99 array (`rank * 10 + file`, where `file` 0–9 = `a–j` and `rank` 0–9 = `1–10`). A precomputed 100-element `PLAYABLE_MASK` marks the 8 omitted squares (`a1, b1, i1, j1, a10, b10, i10, j10`) as non-playable.
- **Infinitum Zones:**
  - White: `e2, f2, e3, f3`
  - Black: `e8, f8, e9, f9`
- **Verified Core (always active):**
  - 92-square geometry & 30-piece starting position matching `docs/rules-reference.md` Section 4 and `assets/board/infinitum-boardv1.png`.
  - Standard King, Queen, Rook, Bishop, Knight, and 1-step forward / diagonal-capture Pawn movement within playable squares.
  - Wizard: queen-like movement; cannot be captured by the opposing King; pawns cannot promote to Wizard.
  - Infinitum enhanced mobility: a piece occupying its friendly Infinitum area may also generate moves from any **vacant** square within its friendly Infinitum area (enemy pieces occupying a square reduce vacant origins; pieces inside the opponent's Infinitum area gain no benefit).
  - Win condition (documented core): capturing the opponent's King ends the game immediately.
- **`RulesConfig` (Provisional / Unverified Rules — all `false` by default per `AGENTS.md` Section 1):**
  Every unverified mechanic from `docs/rules-reference.md` Section 14 is exposed as an explicit flag in `RulesConfig` with `// UNVERIFIED:` comments and separate test suites:
  - `infinitumAllowReposition`: allow moving from one friendly Infinitum square to another vacant square in the same zone.
  - `infinitumRequireUnobstructedOrigin`: require a clear path from actual square to virtual origin (if `false`, any vacant square in the 2×2 zone is usable directly).
  - `infinitumActualSquareVacant`: treat the piece's actual Infinitum square as vacant when ray-casting from a virtual origin (if `false`, the piece's own square blocks rays passing through it). _(Design call — added per §7.6.)_
  - `infinitumAllowInZoneCapture`: allow using a virtual origin to capture an enemy piece occupying another square inside the same friendly Infinitum area. _(Design call — added per §7.6.)_
  - `infinitumApplyToPawns`: allow pawns inside friendly Infinitum squares to use virtual origins.
  - `pawnDoubleStep`: allow pawns on any of the 6 starting pawn squares to advance 2 squares. _(Design call: checks starting-square occupancy rather than tracking per-pawn unmoved history in FEN, marked `// UNVERIFIED:` until official pawn rules are confirmed.)_
  - `enPassant`: allow en passant captures (requires `pawnDoubleStep`).
  - `promotionOnLastPlayableSquare`: promote on `a9/b9/i9/j9` (White) and `a2/b2/i2/j2` (Black) in addition to rank 10/1.
  - `castlingEnabled`: enable the 5 historical Pestaño castling configurations (with sub-flags for attack/through-check restrictions).
  - `enforceCheckLegality`: forbid moving into or ignoring check (turns win condition into checkmate instead of physical King capture).
  - `drawByStalemate`: when `enforceCheckLegality` is `true`, treat no-legal-moves-not-in-check as a draw. _(Design call — explicit flag.)_
  - `drawByInsufficientMaterial`: declare a draw when neither side has sufficient capturing/mating material. _(Design call — explicit flag.)_
  - `drawByRepetition` / `drawByMoveRule`: configurable repetition (3-fold) and quiet-move (50-move) draw thresholds.

  _(Design call on Rules Profile switching: `RulesConfig` is locked during an active Play-vs-Computer match—changing rules starts a new game. In Analysis Mode, changing `RulesConfig` prompts to reset the move tree from the current or starting position and clears the engine transposition table so no illegal history remains.)_

### 6.2. Notation & Move Disambiguation (`src/rules/notation.ts`)

- **Infinitum-FEN:** 10 ranks separated by `/`, using `KQRBNWP` / `kqrbnwp`, digits `1–10` for empty playable squares, and `#` for non-playable squares (e.g., rank 10 starts `##rnqknr##`), followed by active color, castling/flags, en passant target, halfmove clock, and fullmove number.
- **Castling Disambiguation _(Design call)_:** Because Kingside 2 (`f1→g1`) and Queenside 3 (`f1→e1`) share the same King `(from, to)` squares as normal 1-square King moves, `Move` carries an explicit `castlingType?: 'K1' | 'K2' | 'Q1' | 'Q2' | 'Q3'`. In algebraic notation, the 5 castling moves serialize unambiguously as `O-O-1`, `O-O-2`, `O-O-O-1`, `O-O-O-2`, `O-O-O-3`. In the board UI, clicking/dragging the King onto `g1`/`e1` (or `g10`/`e10`) when both a normal King move and castling are legal opens a lightweight 2-option inline picker ("King move" vs. "Castle").
- **Game Import/Export:** Structured JSON (lossless, preserves variations, annotations, and `RulesConfig` used) plus readable algebraic move-list export/import.

### 6.3. Engine (`src/engine/`)

The board supplies its diagram and zone order to `src/rules/movement.hpp`. This code owns legal movement, move application, attack detection and automatic outcomes. `movement.cpp` exposes a small WebAssembly interface to `movement.js`. Coordinates use `(10 - rank) * 10 + fileIndex`. The first 100 bytes hold cells, followed by the side, rook rights, castling history and quiet half-move count. C++ searches copies of positions so returning from a child restores the parent. The port preserves the existing training rules, including unresolved interpretations discussed in the [rules reference](rules-reference.md).

Both modes call the C++ search through WebAssembly. On the Analysis Board, one to four dedicated workers run `analysis.cpp` at successive depths from 1 to 17 plies. The board and worker share the compiled module and have separate memory. The coordinator rebuilds each branch's reversible history. When the position changes, it ignores stale replies and can reuse idle workers and their private tables. A busy worker has up to 24 ms to finish its batch before replacement. Closing the board, switching off, reaching the limit or timing out terminates the pool. Flipping preserves the search. The evaluation bar, engine panel and suggested arrows stay exclusive to Analysis Board.

The C++ search uses negamax with alpha-beta pruning and principal variation search. Analysis uses widening aspiration windows from depth 4. A 64-bit Zobrist key indexes a 262,144-entry transposition table per worker. Score reuse checks reversible history and the quiet count. Restricted roots never write unrestricted bounds. Move ordering uses hash and continuation hints, a legal recapture estimate up to six exchanges, killers and history. Late quiet moves can receive reduced depth with a full re-search on improvements. The root at depth 3 keeps every move at full depth to catch quiet setups for mate in two.

The shared generator maintains two occupancy words per side, with early exit for legal move existence and a capture/promotion mode. Quiescence extends up to six plies and searches all legal check evasions within that limit. It can skip unfavorable direct captures outside check unless they promote or give check. The exchange estimate uses the least valuable legal recapturer and can miss positional sacrifices.

Evaluation incrementally updates material, square bonuses, game phase and a pawn cache key. It scores passed, connected, isolated and doubled pawns, king cover, pressure near the king, undefended targets and distinct pseudo-legal destinations, including projected moves. In sparse pawnless endings it rewards restricting the lone king and approaching with the stronger king. The weights are heuristics for this training profile. The score is in pawn units, positive for White, with M indicating a predicted mate. The bar is a nonlinear score display, not a win probability.

The panel reports the last completed depth and live total nodes. The engine gear controls Search time (1–60 seconds per position or ∞ for no time cutoff), Multiple lines (0 hides continuations and arrows, 1–5 shows each ranked line with an arrow for its first move), and Threads (1–4, capped by reported hardware concurrency). The strongest move has a green arrow and alternatives have translucent slate arrows. Defaults are ∞, one line and one worker. Changing a setting restarts analysis. Workers partition the first three iterations. Deeper parallel and multiple-line searches prioritize the last leaders, then assign remaining batches as workers become free. A worker can stop searching a batch once its upper bound falls below the current last qualifying score at the same depth. The coordinator merges only complete depths and retains ordering hints by move-tree node. Message passing keeps direct file loading usable without requiring shared memory or server headers. The time limit stops all workers and retains the last complete set of lines. Depth 17 remains the ceiling. Switch off Engine to stop. The worker replays its continuation against legal moves and the client checks the first move against the active position.

#### Engine verification

The normal engine suite includes 20 mirrored projection, promotion and Wizard mate positions. Their solutions are checked by enumerating legal moves and replies under the current rules. These synthetic fixtures are regression checks, not a measure of general playing accuracy.

For comparison against the pre-upgrade engine in PowerShell, use the following commands with Node 24 and a trusted baseline with the same WebAssembly move format.

```powershell
git show 1000559:dist/infinitum.js | node tests/engine/benchmark.js --baseline
git show 1000559:dist/infinitum.js | node tests/engine/benchmark.js --baseline --pairs 6 --ms 20 --plies 100
git show 1000559:dist/infinitum.js | node tests/engine/benchmark.js --baseline --pairs 1000 --races --depth 2 --plies 80
```

The first command times six seeded positions at depth 6, excluding worker startup and UI rendering. Repeat it to account for timing noise. The other two play each setup with colors swapped. Timed play uses the last iteration completed within the budget, recording any late first iteration separately. Synchronous benchmark calls can overrun the budget and the late result is discarded if a prior iteration exists. The race set contains 1,000 constructed two-pawn positions. Games reaching the ply cap without an outcome are reported as unfinished. These tests do not establish an Elo rating or time to depth 17.

#### Play vs Computer

`testing.js` runs one worker per bot move. Search starts at two plies, which includes the opponent’s reply. Each completed depth supplies a legal fallback. With little time left the bot shortens its normal delay and search budget using the remaining clock and increment. Hints use Focused search without intentional errors.

| Level | Target plies | Good | Inaccuracy | Mistake | Blunder |
| --- | ---: | ---: | ---: | ---: | ---: |
| Casual | 3 | 45% | 25% | 18% | 12% |
| Club | 4 | 65% | 20% | 10% | 5% |
| Focused | 5 | 80% | 13% | 5% | 2% |

These are sampling targets. The bot compares alternatives with its best score from the mover’s perspective. Estimated losses of 50, 120 and 250 centipawns mark the start of each error category. A two-ply screen filters out obvious losses. The bot rechecks up to six candidates at the target depth and caps deliberate losses at 350 centipawns. It favors a better move when a category is unavailable and skips deliberate errors in check and on detected mate lines. A deeper review can still find mistakes.

Run `node tests/engine/testing.js --self-play` for a seeded comparison. Each pair plays both colors for up to 40 plies per game. A separate depth-five search grades moves using the same evaluator. This short, untimed sample measures opening and early middlegame decisions, with no external strength calibration.

#### Build and verification

Open `index.html` directly or serve it locally. The checked-in `dist/infinitum.js` embeds the WASM bytes for offline loading. Rebuild it after C++ changes with `.\scripts\build-engine.ps1 -Zig C:\path\to\zig.exe` using Zig 0.14.1 (Clang and wasm-ld). The default compiler path is `scripts/.toolchain/ziglang/zig.exe`. Compiler and intermediate files stay ignored. No toolchain is needed to run the site.

Run `.\tests\rules\board.ps1`, `node tests/engine/testing.js` (Node 24) and `.\tests\ui\dashboard.ps1`. The starting move-tree counts through three plies are 35, 1,190 and 48,468. Worker tests cover cancellation, repetition history, both mate signs and the depth cap on short terminal lines. Those fixtures do not measure time to depth 17 in the opening.

For optional mobile regression checks, run `node tests/ui/mobile.js` in an environment with Playwright, WebKit and Chromium available. Set `CHROME_PATH` to a local Chrome executable to use it for the Chromium run. These tests emulate touch input and resize an open game across phone, tablet and desktop viewports. They check board geometry, piece sizing, analysis arrows, settings, navigation, bot responses and game controls. Check animation smoothness on physical devices separately.

### 6.4. Proposed UI roadmap (`src/ui/`)

- **Aesthetic:** Minimalist dark/light theme inspired by Chess.com and Lichess—flat crisp colors, high-contrast coordinates (`a–j`, `1–10`), distinct gold/crimson styling for the two 2×2 Infinitum areas (customizable), and clean SVG pieces including a custom-designed Wizard SVG matching the proportions of the standard set.
- **Board Interaction:** Click-to-move and drag-and-drop, legal destination dots/rings, last-move highlight, right-click square highlights/arrows, and engine best-move arrows.
- **Analysis Mode:** Vertical evaluation bar, real-time Multi-PV panel with depth/NPS/nodes, interactive move tree with branching variations, Board Editor (place/remove pieces, set side to move, validate position), Game Review (step-by-step accuracy & move classifications), and Import/Export.
- **Play Against Computer:** Setup bar (side, difficulty, optional clock, starting position or custom FEN), in-game controls (hint arrow, undo, restart, resign), and one-click "Analyze Game" transition into Analysis Mode when finished.

---

## 7. Phased Delivery Plan

1. **Phase 1 — Project Setup & Core Rules Engine (`src/rules/` + `tests/rules/`):**
   Scaffold approved root configs & dependencies; implement 92-square board, starting position, verified piece/Wizard/Infinitum movement, `RulesConfig` provisional flags, notation, and comprehensive Vitest unit tests.
2. **Phase 2 — Interactive Board & Analysis Shell (`src/ui/board/` + `src/ui/analysis/`):**
   Render the 92-square board, custom SVG piece set (including Wizard), click & drag interaction, legal move indicators, move history/variation navigation, Board Editor, and Import/Export.
3. **Phase 3 — Chess Infinitum Engine (`src/engine/` + `tests/engine/`):**
   Implement static evaluation (Infinitum & Wizard aware), Negamax/Alpha-Beta + TT + Quiescence + Multi-PV in a Web Worker, cancellation handling, and engine unit/tactical tests.
4. **Phase 4 — Full Analysis Mode & Play Against Computer:**
   Connect live eval bar, Multi-PV lines, best-move arrows, Game Review classification, bot difficulty levels, hints, undo/restart, optional clock, local storage persistence, and responsive polish.

---

## 8. Dependencies & Root Files Requiring Approval

Per `AGENTS.md` Sections 5 & 7, the following root files and minimal dependencies will be added only upon your approval:

- **Root config files:** `index.html`, `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`
- **Runtime dependencies:** `react`, `react-dom`
- **Dev dependencies:** `typescript`, `vite`, `@vitejs/plugin-react`, `vitest`, `@types/react`, `@types/react-dom`

No heavy UI component frameworks, CSS preprocessors, or backend libraries are needed.

---

## 9. Left to the Builder

- Internal move bit-packing / data layout optimizations inside `src/rules/` and `src/engine/` (as long as public types stay clean and all tests pass).
- Exact CSS token values, spacing, and subtle move animation durations.
- LocalStorage key naming and serialization format details.
- Specific SVG path geometry for the custom Wizard piece (matching the silhouette style of standard Staunton-style 2D pieces and `assets/board/infinitum-boardv1.png`).
