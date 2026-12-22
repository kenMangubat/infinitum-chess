# Chess Infinitum — Architecture & Design Document

**Status** — Local application with a C++20 analysis engine. The original roadmap below includes proposals that have not been implemented. Section 6.3 describes the running engine.

The dashboard runs directly from `index.html` with local CSS, JavaScript and SVG illustrations. On PCs with a fine primary pointer and a viewport of at least 761 × 521 CSS pixels, a gold sidebar sits beside the framed artwork (`assets/hero-scene.png`). Touch devices and compact windows use a floating bottom bar with Home styled like the other active controls. Play opens computer setup and Analysis opens the analysis board. In Study, Getting Started opens a short introduction with a read-only starting board. It uses the shared board renderer with both Wizards present regardless of game settings. Rules & Mechanics opens ten topics. Infinitum Squares highlights either zone or both and compares a White Rook outside the zones, in its own zone and in the opposing zone. Selecting the Rook toggles the ordinary and projected destinations from the shared rules. Projection Mechanics uses five White Rook exercises to show empty origins, friendly and enemy blockers, projected captures and the limit of one projection per move. The orange arrow illustrates one legal route. Wizard Mechanics shares this exercise board for movement, direct and projected King immunity, Rook capture, projection and unsupported checkmate. Each exercise uses a local AnalysisLine to generate moves and adjudicate the result. Pawn Rules covers the six starting pawns, subsequent moves, diagonal captures, blockers and the absence of projection on e8. En Passant replays Black’s advance and uses the recorded move history for interception choices, removal of the passed pawn and expiry after another move. Pawn Promotion shows both sides’ promotion squares and uses the game’s piece chooser even when automatic Queen promotion is enabled. The player can explore the new piece in a solo exercise. Castling covers all three variations on both sides. Select the King first, then the h-file Rook for Short, the c-file Rook for Very Long, or d1 (White) or d10 (Black) for Mini Long. The orange arrows show the final destinations. This lesson uses these controls regardless of game preferences. The restrictions and challenge boards use legal moves from AnalysisLine. Check and Checkmate uses mirrored practice positions and engine-verified escapes. Red threat markers and filtered escape hints are local to the lesson. The opening exercise also allows a pawn move that leaves the King exposed to capture. King Capture reuses the same exercise board for direct and projected captures, ignoring check, a pinned Queen and a one-move challenge. The lesson displays the engine result after the King is taken. Draw Conditions demonstrates the current engine’s stalemate, repetition, quiet move count, bare Kings and agreement outcomes. These thresholds are not officially verified. Each example runs locally with its own history. The final exercise asks players to classify three engine-evaluated positions. Interactive Lessons closes Study and opens the analysis board. Multiplayer remains disabled with “Coming soon” under its label. The bar respects the device's safe area. Tall mobile screens use `assets/hero-portrait.png`, a portrait adaptation of the wide artwork. Settings stays in the upper right on both layouts.

Learn the Pieces offers movement and capture exercises for all seven pieces. The pawn lesson starts with all six White pawns. Select a pawn to reveal its moves, select it again to clear the markers, or choose another pawn. Only the other six piece lessons offer Infinitum movement. These are partial practice positions, with only the selected White piece taking turns. The shared rules generate and apply moves, including castling and promotion. Green marks ordinary destinations, red rings mark captures, and gold marks extra destinations from the friendly zone. The King lesson uses the selected castling method from Settings. Green outlines mark castling targets, and the move picker distinguishes ordinary King moves from castles on shared destinations. Material estimates use the review engine pawn units. Reset restores the exercise and closing the lesson discards it.

Settings opens from the dashboard or either board. Search jumps to a matching option. Changes, including **Reset defaults**, stay in the preview until **Save** applies them and stores them in `localStorage` under `infinitum-settings`. **Cancel** discards the draft.

- **Board & Pieces** offers ten boards, six backgrounds for the two board views, four paired presets and a gallery of the approved Cburnett and Wizard pieces. The 92-square preview uses the shared board renderer and a separate move history for testing moves, orientation and effects. Players can toggle coordinates, last-move highlights, sound, piece movement and game result animations. Wins against the computer can trigger gold particles or confetti, or players can turn off the celebration.
- **Gameplay** groups move input (drag, click or both), legal destinations, promotion to Queen with an Alt override, castling input (Normal, King or Rook), premoves, White on the bottom and confirmation of resignations and draw offers.

Play vs Computer lets players choose a side, time control and bot level before starting a game with the full-width Start game button. Analysis Board and Play vs Computer fill the viewport. Controls stack beneath the board in portrait and move beside it in landscape. On short screens, engine settings temporarily replace the continuation text so that navigation stays accessible. Rotating the device resizes the board and realigns the arrows. Both views use the same board renderer and a single centralized Chess Infinitum ruleset in `src/rules/` (C++ movement and adjudication with a JavaScript bridge and move tree). The Starting position command in the Analysis board menu controls first move and Wizard inclusion for Analysis. The default is White first with Wizards. Applying new settings in Analysis replaces the move tree after a warning when moves exist. Analysis Board supports short algebraic notation, Lichess-style move sub-lines (variations) with right-click variation management, direct vs. Infinitum-projected move indicators, in-check King highlighting, and board/notation reset on close. Each piece is centered at 96% of the square size. The twelve standard SVGs are the unmodified Cburnett set by Colin M. L. Burnett, copied from the Python chess project. See [artwork credit and GPL-2.0-or-later license](../assets/pieces/COPYING.txt). The custom Wizard pair in `assets/pieces/infinitum.svg` uses the same 45 × 45 drawing scale, with White above Black. Flipping changes the display order and keeps the pieces upright. Side selection affects only the computer game. The Analysis Board shows up to five suggested lines with corresponding arrows, completed depth, node count and a White-relative evaluation. Saved games remain planned.

Analysis opens White-side up independently of the bot setup and board flips. In an active bot game, Draw, Resign, and Close (including Escape) pause play for confirmation. The training bot accepts confirmed draws. Confirmed resignation opts into a local training convention where the other side wins, pending official verification. Both results allow move review. Confirming exit discards the session. During move review, clocks and game actions refer to the latest position. The clocks above and below the board follow their respective sides when flipped. Draw and Resign sit between the move list and navigation. In mobile Game Review, the four move buttons stay at the bottom of the panel while the review details scroll.

After any computer game finishes (checkmate, stalemate, draw, timeout or confirmed resignation), the result dialog displays a normalized outcome summary (`By Checkmate`, `By Resignation`, `By Timeout`, `By Agreement`, etc.), player matchup and game stats, and offers Game Review, New Bot, Rematch and Review board. Rematch resets the board, clocks and move history with the same difficulty, time control, Wizard setting, player color and first mover, including resolved random choices. Game Review transitions the finished game and its move history directly into Analysis Board and launches on-demand full-game analysis in a dedicated WASM worker (`GameReviewer`). Each move is evaluated at its own root position and exact same search depth (`minDepth = 6`, up to depth `7–8` when within the per-move budget) using the warm transposition table, eliminating cross-ply horizon oscillation and resignation/timeout score distortion; forced single-reply moves are marked neutrally without inflating Best counts, and side accuracies use a harmonic + volatility-weighted blend. Move classifications cover Brilliant, Great, Best, Excellent, Good, Forced, Inaccuracy, Mistake, Miss, and Blunder using crisp `64 × 64` vector SVG badges in `assets/icons/classifications/*.svg`, displayed in the summary panel, move list, move coaching banner, and board destination overlay. Choosing New Bot closes the finished game and opens setup over the dashboard. Closing setup returns to the dashboard. Review board, Close or Escape dismisses the result and leaves Play again available below the moves. The interface uses a warm, low-fatigue Chess.com-inspired dark charcoal palette (`#262421` / `#302e2b` / `#81b64c`) with updated geometric SVG icons while leaving all approved Cburnett and Wizard piece assets untouched. On mobile portrait viewports, Play vs Computer uses a Lichess-style layout that hides the vertical notation table to maximize board size while keeping clocks, game actions and real-time move review arrows in a compact bottom bar with iOS safe-area padding.

Piece motion uses a CSS transform on the existing piece artwork. Clicks, taps, bot replies and single-step move review use a distance-based glide. Medium caps it at 320 ms and settles a drag in 100 ms. Slow and Fast scale the timing. Natural varies linearly with travel distance up to 420 ms. Both castling pieces finish together. Multi-move jumps and reduced-motion playback update immediately. Reduced motion also suppresses result effects. In live Play vs Computer games, players can queue unlimited sequential premoves while the computer is thinking (click or drag, including promotion and castling choices, cancelled on right-click or Escape); each queued premove is validated against WASM `legalMoves()` upon the player's turn and the entire remaining queue clears immediately with a brief red flash if the next premove becomes illegal (e.g., King in check, pinned piece, or captured premove piece).

The board uses ten local WAV effects from the Python chess project in `assets/sounds/`. Both modes play one cue per move, prioritizing checkmate, stalemate, other game endings, check, promotion, castling, capture and ordinary moves in that order. Analysis uses the player's move sound for either color. Bot games distinguish player and computer moves and play a start sound on each new game or rematch. Resignation, agreed draw and timeout play the end sound. Review replays the selected move’s original cue. The source promotion and game start clips sound identical. Blocked audio never delays play.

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
| **3. C++ Fork of Fairy-Stockfish (WASM)**                 | Fork Fairy-Stockfish C++ source to add Infinitum virtual origins, Wizard immunity, and two castling configurations.               | Highest theoretical playing strength, but **violates `AGENTS.md` Section 3** (duplicates rules in C++ separately from `src/rules/`), brittle as rules change, and heavy Emscripten maintenance.                                                                                     | Rejected                                                          |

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

### 6.1. Board and rules model (`src/rules/`)

The current [project rules and audit](rules-reference.md#14-verification-status-and-project-audit) describe the board, castling, pawn rights, Magic Squares and adjudication. The board array runs from rank 10 down to rank 1. Eight cut corners are encoded as `#`. The approved board image predates the change to f9 for the Black Wizard. Artwork is unchanged.

A piece appears once on the board. The shared generator expands the eligible origins of a player's non-pawn pieces inside their own Magic Squares only. Real occupants stop rays and remove origins. Captures and check detection apply only to physical squares (except en passant). The engine and move tree use the same final-position legality test.

### 6.2. Move identity and notation

A packed move stores source, destination, promotion or castle code, a projected-origin bit and an optional removed square plus one in bits 25–31 (used for en passant captures). JavaScript treats codes as unsigned 32-bit values.

A King move and a kingside castle sharing `g1`/`g10` are distinct choices. The two internal castle IDs are `K2` (`K f1–g1, R h1–f1`) and `Q3` (`K f1–d1, R c1–e1`). They display as `O-O` and `O-O-O`. Selecting a King with castling rights highlights both the King's landing square (`g1`/`d1` or `g10`/`d10`) and the friendly Rook's square (`h1`/`c1` or `h10`/`c10`, which castles immediately on click or drag). En passant uses the ordinary pawn-capture notation. A Black-first line starts with `1...` and White replies on move 2.

### 6.3. Engine (`src/engine/`)

The board supplies its diagram and zone order to `src/rules/movement.hpp`. This code owns legal movement, move application, attack detection and automatic outcomes. `movement.cpp` exposes a small WebAssembly interface to `movement.js`. Coordinates use `(10 - rank) * 10 + fileIndex`. The 107-byte position packet holds 100 board cells, side, rook rights, castling history, quiet half-move count, an eight-bit mask of eligible starting pawns, and the last interceptable pawn’s destination and stride. Only an immediately legal en passant right affects repetition. Position and transposition keys account for both types of pawn rights. Search uses copies of the position, so returning from a child restores all rights and removed pieces.

Both modes call the C++ search through WebAssembly. On the Analysis Board, one to four dedicated workers run `analysis.cpp` at successive depths from 1 to 17 plies. The board and worker share the compiled module and have separate memory. The coordinator rebuilds each branch's reversible history. When the position changes, it ignores stale replies and can reuse idle workers and their private tables. A busy worker has up to 24 ms to finish its batch before replacement. Closing the board, switching off, reaching the limit or timing out terminates the pool. Flipping preserves the search. The evaluation bar, engine panel and suggested arrows stay exclusive to Analysis Board.

The C++ search uses negamax with alpha-beta pruning, principal variation search, Null-Move Pruning (guarded by non-pawn material), Reverse Futility Pruning, Internal Iterative Reduction, interior Check Extensions, Futility Pruning, and Late Move Pruning (skipped in pure pawn endgames and near-promotion pushes). Analysis uses widening aspiration windows from depth 4. A 64-bit Zobrist key indexes a 524,288-entry packed generational transposition table per worker. Score reuse checks reversible history and the quiet count. Restricted roots never write unrestricted bounds. Move ordering uses hash and continuation hints, lazy legal recapture (SEE) up to six exchanges, killers, countermoves, and history gravity with fail-low malus. Late quiet moves can receive improving-aware reduced depth with a full re-search on improvements. The root at depth 3 keeps every move at full depth to catch quiet setups for mate in two.

The shared generator maintains two occupancy words per side, with early exit for legal move existence and a capture/promotion mode. Quiescence extends up to eight plies and searches all legal check evasions within that limit. It can skip unfavorable direct captures outside check unless they promote or give check. The exchange estimate uses the least valuable legal recapturer and can miss positional sacrifices.

Evaluation incrementally updates tapered opening/endgame material and symmetric 92-square piece-square tables, game phase, bishop counts, and a pawn cache key. It scores exact staggered-edge promotion distances, passed/connected/isolated/doubled pawns, endgame passed-pawn king tropism and rule-of-the-square unstoppable passers, Bishop pair, Rook open and semi-open files, Infinitum zone activation/self-blocking/enemy-zone disruption, king cover, multi-attacker Wizard/Queen king-zone synergy, undefended targets, tempo, and distinct pseudo-legal destinations including projected moves. In sparse pawnless endings it rewards restricting the lone king and approaching with the stronger king. The weights are heuristics for this training profile. The score is in pawn units, positive for White, with M indicating a predicted mate. The bar is a nonlinear score display, not a win probability.

The panel reports the last completed depth and live total nodes. The engine gear controls Search time (1–60 seconds per position or ∞ for no time cutoff), Multiple lines (0 hides continuations and arrows, 1–5 shows each ranked line with an arrow for its first move), and Threads (1–4, capped by reported hardware concurrency and defaulting to half of available cores up to 4). The strongest move has a green arrow and alternatives have translucent slate arrows; when King-onto-Rook castling is active, castling arrows point to the friendly Rook so `O-O` is visually distinct from `Kg1`. Changing a setting restarts analysis. Workers partition the first three iterations. Deeper parallel and multiple-line searches prioritize the last leaders, then assign remaining batches as workers become free. A worker can stop searching a batch once its upper bound falls below the current last qualifying score at the same depth. The coordinator merges only complete depths and retains ordering hints by move-tree node. Message passing keeps direct file loading usable without requiring shared memory or server headers. The time limit stops all workers and retains the last complete set of lines. Depth 17 remains the ceiling. Switch off Engine to stop. The worker replays its continuation against legal moves and the client checks the first move against the active position.

#### Engine verification

The normal engine suite includes 36 mirrored projection, promotion, minor-piece and Wizard mate positions. Their solutions are checked by enumerating legal moves and replies under the current rules. These synthetic fixtures are regression checks, not a measure of general playing accuracy.

Use Node 24 for local benchmarks. Only compare against a trusted build with the same rules and move and packet formats. Earlier builds using five castlings and 104-byte positions are incompatible.

```powershell
node tests/engine/benchmark.js --depth 6
# Set $revision to a compatible revision before the next two commands.
git show "${revision}:dist/infinitum.js" | node tests/engine/benchmark.js --baseline --pairs 6 --ms 20 --plies 100
git show "${revision}:dist/infinitum.js" | node tests/engine/benchmark.js --baseline --pairs 1000 --races --depth 2 --plies 80
```

The first command times six seeded positions at depth 6, excluding worker startup and UI rendering. Repeat it to account for timing noise. The other two play each setup with colors swapped. Timed play uses the last iteration completed within the budget, recording any late first iteration separately. Synchronous benchmark calls can overrun the budget and the late result is discarded if a prior iteration exists. The race set contains 1,000 constructed two-pawn positions. Games reaching the ply cap without an outcome are reported as unfinished. These tests do not establish an Elo rating or time to depth 17.

#### Play vs Computer

`testing.js` runs one worker per bot move. Search starts at two plies, which includes the opponent’s reply. A held piece never delays a bot reply or the clock switch. With no premoves queued, the board keeps the drag active if the piece still has legal moves and refreshes its targets. Each completed depth supplies a legal fallback. With little time left the bot shortens its normal delay and search budget using the remaining clock and increment. Hints use Focused search without intentional errors.

| Level | Target plies | Good | Inaccuracy | Mistake | Blunder |
| --- | ---: | ---: | ---: | ---: | ---: |
| Casual | 3 | 45% | 25% | 18% | 12% |
| Club | 4 | 65% | 20% | 10% | 5% |
| Focused | 5 | 80% | 13% | 5% | 2% |

These are sampling targets. The bot compares alternatives with its best score from the mover’s perspective. Estimated losses of 50, 120 and 250 centipawns mark the start of each error category. A two-ply screen filters out obvious losses. The bot rechecks up to six candidates at the target depth and caps deliberate losses at 350 centipawns. It favors a better move when a category is unavailable and skips deliberate errors in check and on detected mate lines. A deeper review can still find mistakes.

Run `node tests/engine/testing.js --self-play` for a seeded comparison. Each pair plays both colors for up to 40 plies per game. A separate depth-five search grades moves using the same evaluator. This short, untimed sample measures opening and early middlegame decisions, with no external strength calibration.

#### Build and verification

Open `index.html` directly or serve it locally. The checked-in `dist/infinitum.js` embeds the WASM bytes for offline loading. Rebuild it after C++ changes with `.\scripts\build-engine.ps1 -Zig C:\path\to\zig.exe` using Zig 0.14.1 (Clang and wasm-ld). The default compiler path is `scripts/.toolchain/ziglang/zig.exe`. Compiler and intermediate files stay ignored. No toolchain is needed to run the site.

Run `.\tests\rules\board.ps1`, `node tests/engine/testing.js` (Node 24) and `.\tests\ui\dashboard.ps1`. For either first mover, the starting move-tree counts through three plies are 41, 1,677 and 76,185 with Wizards, or 33, 1,087 and 39,409 without them. Worker tests cover cancellation, repetition history, both mate signs and the depth cap on short terminal lines. Those fixtures do not measure time to depth 17 in the opening.

For browser regression checks, run `node tests/ui/mobile.js` in an environment with Playwright, WebKit and Chromium available. Set `CHROME_PATH` to a local Chrome executable to use it for the Chromium run. These tests check desktop and touch dashboard layouts, then emulate touch input and resize an open game across phone, tablet and desktop viewports. They check board geometry, piece sizing, analysis arrows, settings, navigation, bot responses and game controls. Check animation smoothness on physical devices separately.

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
