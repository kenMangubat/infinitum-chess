# Chess Infinitum — Ruleset and Technical Reference

## 1. Project Context

I am developing a Chess Infinitum web application focused exclusively on position analysis and playing against a computer engine. There will be no online multiplayer functionality.

Chess Infinitum is a chess variant invented by Benjamin B. Lim Jr. (Boojie Lim) in Cebu, Philippines.

This document records the project owner's written specification and clarifications of 13 December 2026. Sections 13 and 14 distinguish the project rules from the available evidence. Tournament certification remains open.

## 2. Board Geometry

- Board dimensions: 10×10.
- Total playable squares: 92.
- Files: a, b, c, d, e, f, g, h, i, j.
- Ranks: 1 through 10.
- Eight squares are removed from the rectangular grid.
- White is positioned at the bottom.
- Black is positioned at the top.

### Non-playable Squares

- a1
- b1
- i1
- j1
- a10
- b10
- i10
- j10

These squares do not exist as playable destinations.

## 3. Starting Pieces

Each player starts with 14 pieces, or 15 with Wizards enabled.

- 1 King
- 1 Queen
- 2 Rooks
- 2 Knights
- 2 Bishops
- 1 optional Wizard
- 6 Pawns

Both sides use the same Wizard setting. Either side can move first, independently of the player’s chosen color.

## 4. Starting Position

The owner specified f9 for the Black Wizard, directly in front of the King. The older reference image shows e9. The playable diagram follows the written instruction. Without Wizards both Wizard squares are empty.

### White

| Piece | Starting squares |
|---|---|
| King | f1 |
| Queen | e1 |
| Rooks | c1, h1 |
| Knights | d1, g1 |
| Bishops | d2, g2 |
| Wizard | f2 |
| Pawns | c2, d3, e4, f4, g3, h2 |

### Black

| Piece | Starting squares |
|---|---|
| King | f10 |
| Queen | e10 |
| Rooks | c10, h10 |
| Knights | d10, g10 |
| Bishops | d9, g9 |
| Wizard | f9 |
| Pawns | c9, d8, e7, f7, g8, h9 |

### Board Representation

Symbols:

- K = White King
- Q = White Queen
- R = White Rook
- N = White Knight
- B = White Bishop
- W = White Wizard
- P = White Pawn
- Lowercase letters represent Black pieces.
- Period (.) represents an empty playable square.
- Number sign (#) represents a non-playable square.

```text
    a b c d e f g h i j

10  # # r n q k n r # #
 9  . . p b . w b p . .
 8  . . . p . . p . . .
 7  . . . . p p . . . .
 6  . . . . . . . . . .
 5  . . . . . . . . . .
 4  . . . . P P . . . .
 3  . . . P . . P . . .
 2  . . P B . W B P . .
 1  # # R N Q K N R # #
```

## 5. Conventional Piece Movement

Outside the special Infinitum mechanics, traditional chess pieces generally retain their conventional movement patterns.

### King

Moves one square horizontally, vertically, or diagonally.

### Queen

Moves any number of squares horizontally, vertically, or diagonally.

### Rook

Moves any number of squares horizontally or vertically.

### Bishop

Moves any number of squares diagonally.

### Knight

Moves in an L-shaped pattern and can jump over intervening pieces.

### Pawn

Pawns advance toward the opposing end. See sections 8 and 9 for first moves, captures and promotion.

## 6. Wizard

The Wizard is an additional piece unique to Chess Infinitum.

The optional Wizard moves and captures like a Queen along unobstructed rays. A King may never capture a Wizard, even through a projection. Other opposing pieces can capture it if the move leaves their King safe. A Wizard can deliver adjacent checkmate without support. Captured Wizards cannot return through promotion or any other move.

## 7. Infinitum Squares

Chess Infinitum contains two special 2×2 areas.

### White Infinitum Area

- e2
- f2
- e3
- f3

### Black Infinitum Area

- e8
- f8
- e9
- f9

### 7.1. Projection and blocking

White owns e2, f2, e3 and f3. Black owns e8, f8, e9 and f9. A King, Queen, Rook, Bishop, Knight or Wizard on its own side's Magic Squares can move and attack from its physical square and each physically empty square in that cluster. On the opponent's Magic Squares, a piece retains only its ordinary movement. Pawns never project. Any physical occupant blocks projection from its square and stops sliding rays. Knights jump normally. The physical source continues to block rays until the move is made. Extra origins never chain.

### 7.2. Captures and checks

A Magic Square grants extra starting points for movement. The piece itself remains on one square. To capture it, the attacker must reach that square. En passant remains a separate pawn rule.

- A Black Bishop on b7 can follow c6–d5–e4–f3–g2–h1 until blocked. Moving to an empty f3 leaves a White Wizard on f2 untouched.
- After `1. e5 Ne8 2. Ne2 Ng7 3. O-O Nf5 4. Bb4`, Black can play `Ne3`. White's Knight stays on e2 and the Wizard stays on f2. Black can also play `Nxg3` because a White pawn occupies g3.

A King is in check only if its physical square is attacked (directly or via an enemy piece attacking from the enemy's own Magic Squares). Every move is checked after all relocations and removals. Moving a blocker can create a new projection and expose a King.

### 7.3. Starting example

The White Wizard on f2 projects from e2, e3 and f3. The Black Wizard on f9 projects from e9, e8 and f8. Additional origins disappear as those squares fill.

### 7.4. Historically Reported Maximum Mobility

A historical article published in 2005 reports the following theoretical maximum controlled squares:

| Piece | Maximum controlled squares |
|---|---:|
| Queen | 61 |
| Wizard | 61 |
| Bishop | 37 |
| Rook | 35 |
| Knight | 24 |
| King | 15 |

These figures have not been independently validated and should not be treated as definitive engine test results.

## 8. Pawn Rules

White advances toward rank 10 and Black toward rank 1. Every traversed square must be clear. A move or capture permanently uses that pawn’s first-move right, even if the pawn arrives on another pawn’s starting square.

| White start | Black start | Initial advance |
|---|---|---|
| c2, h2 | c9, h9 | 1, 2 or 3 |
| d3, g3 | d8, g8 | 1 or 2 |
| e4, f4 | e7, f7 | 1 |

Later advances are one square. Captures go one square diagonally forward onto a physically occupied square (or en passant). Pawns occupy their actual square only and never project.

After a two- or three-square opening advance, an adjacent pawn can immediately capture onto a crossed square one diagonal step forward. Remove the advancing pawn from its landing square. After c2–c5, Black can play d4×c3 or d5×c4 if the corresponding pawn is present (including if pinned, under King-Capture rules). After c9–c6, White can play d7×c8 or d6×c7. Any intervening move ends the right.

## 9. Pawn Promotion

Promote on the last playable square of the destination file, including after a capture. On c–h this is rank 10 for White and 1 for Black. On a, b, i and j the cut corners make it rank 9 for White and 2 for Black. The choices are Queen, Rook, Bishop and Knight only.

## 10. Castling

The King and participating Rook must be unmoved. Every square between them must be empty, and the King must be safe before, on every square it passes through (`e1` / `e10` for normal long castle), and on its landing square (`g1`/`d1`/`e1` or `g10`/`d10`/`e10`).

| Variation | White | Black | Notation |
|---|---|---|---|
| Short castle (`K2`) | K f1–g1, R h1–f1 | K f10–g10, R h10–f10 | `O-O` |
| Long castle (`Q2`) | K f1–d1, R c1–e1 | K f10–d10, R c10–e10 | `O-O-O` |
| Long castle e-file (`Q3`) | K f1–e1, R c1–f1 | K f10–e10, R c10–f10 | `O-O-O(e)` |

The 2005 article in section 13 describes five historical configurations. These three variations (short castle, normal long castle, and e-file long castle) match the owner's specification.

## 11. Winning Conditions

The project uses **Checkmate and OTB King-Capture victory**:

- **Checkmate (`White wins · Checkmate` / `Black wins · Checkmate`):** The game ends immediately if the side to move is in check, cannot capture the opponent’s King right now, and has no move that leaves its own King safe.
- **King Capture (`White wins · King captured` / `Black wins · King captured`):** As long as the side to move is not checkmated or stalemated, check is not enforced as a legal-move block — a player may ignore an attack on their King, move a pinned piece, or step their King onto an attacked square, and the opponent wins immediately by physically capturing the King.
- **Pinned King Capture:** Even if a piece is pinned (or its own King is under attack with no escape), it may legally capture the opponent’s King and claim immediate victory.
- The opposing King still **cannot** capture the Wizard.
- Castling safety remains enforced: a King cannot castle out of, through, or into an attacked square.
- No check highlight, check sound, or `+`/`#` check notation is shown in the UI (true OTB feel).

## 12. Draw Conditions

The app adjudicates stalemate, threefold repetition, 100 quiet plies, bare Kings and agreement. A single Bishop or Knight can mate using its own Magic Squares. With Black’s King on c1, White can mate with Kb3 and Bd1–e2 or Ka2 and Ng1–e2.

The exact thresholds and conditions are not yet verified.

### Rules Requiring Verification

- Stalemate.
- Threefold repetition.
- Fivefold repetition.
- Fifty-move rule.
- Seventy-five-move rule.
- Insufficient mating or capturing material.
- Draw by mutual agreement.
- Timeout when the opponent has insufficient material.

Traditional FIDE chess draw rules cannot automatically be assumed to apply to Chess Infinitum.

## 13. Primary and Secondary References

### Reference 1 — Inventor's Patent Application

Title: Chess Infinitum

Inventor: Benjamin B. Lim Jr.

Application number: PH1/2021/050482

Filing date: September 23, 2021

Publication date: April 3, 2023

URL:
https://patents.google.com/patent/PH12021050482A1/en

### Reference 2 — Official IPOPHL Publication

Intellectual Property Office of the Philippines.

Invention Publication, Volume 26, Number 38.

April 3, 2023.

Page 15.

URL:
https://onlineservices.ipophil.gov.ph/patgazette/IPASJournal/V26N38_Inv_1st.pdf#page=15

### Reference 3 — Video evidence

- [Kamatyas, base setup and rules](https://www.youtube.com/watch?v=RE8oR5KRzSo&t=40s). The opening previews around 0:40–1:10 show the cut corners, colored clusters and formations.
- [Kamatyas, Wizard tutorial and game](https://www.youtube.com/watch?v=RjywkTAFzpo&t=20s). The opening previews show a populated board and piece demonstrations. Gameplay is visible from about 3:40.

The audit inspected YouTube descriptions and timeline preview frames. Those previews do not establish exact coordinates, every move between frames or spoken restrictions. A playable recording or transcript would be needed to verify the full explanations independently.

Additional historical link


Chess Infinitum Rules — Part 2.

IM Roderick Nava, Kamatyas YouTube channel.

May 2, 2022.

URL:
https://www.youtube.com/watch?v=qVZX4Kptj4U

Additional video search:
https://www.youtube.com/results?search_query=Kamatyas+Chess+Infinitum+Rules

The spoken contents of the video have not yet been independently transcribed and verified.

### Reference 4 — BoardGameGeek

Chess Infinitum game description.

URL:
https://boardgamegeek.com/boardgame/425218/chess-infinitum

### Reference 5 — Historical Article

Title: Powerchess, Chess Infinitum; Art and Lucy

Author: Frank "Boy" Pestaño

Published: August 6, 2005

URL:
https://chessmoso.blogspot.com/2005/08/

This source documents historical Infinitum mechanics, maximum piece mobility, and castling configurations. Its rules may differ from current tournament rules.

## 14. Verification status and project audit

The [inventor's published patent abstract](https://patents.google.com/patent/PH12021050482A1/en) supports the 92-square board, six pawns per side, four Magic Squares per side, Queen-like Wizard movement, immunity from King capture and Wizard mating ability. The detailed project rules follow the owner's specification and explicit clarifications where the public evidence was inconclusive.

| Area | Earlier implementation | Current project rule |
|---|---|---|
| Board and formation | Geometry, clusters, pawns and conventional pieces matched. Black Wizard was on e9 and Wizards were mandatory. | f2 and f9, or both absent. Duplicate Wizards are rejected. |
| First move | White always started. Notation assumed White on odd plies. | White, Black or random starter. Black-first notation begins with 1... |
| Castling | Five historical configurations. | Three legal configurations (short `O-O`, long `O-O-O`, and e-file long `O-O-O(e)`) with ordinary King moves still selectable. |
| Pawns | Single pushes only, no first-move history or en passant. Promotion already matched. | Staggered initial strides, mirrored immediate interceptions, preserved promotion. |
| Projection | Either color could gain extra origins on either cluster. | Only non-pawns on their own Magic Squares gain extra origins. |
| Captures and checks | An attack on an empty Magic Square could capture or check a piece elsewhere in the cluster. | Only the occupied square counts for attacks on that piece. Checkmate ends the game immediately when no safe move or King capture exists; otherwise OTB King-Capture applies (missed checks, pinned pieces, and pinned King captures are legal; Kings still cannot capture Wizards, and castling retains safety checks). No UI check highlights or check sounds. |
| Draws | A single minor piece ended the game automatically. | Bare Kings only for insufficient material. |
| History and engine | State keys omitted pawn rights. | Search, undo and replay preserve pawn rights and the square of a pawn removed en passant. |
| Interface | A landing on an empty Magic Square could prompt for a victim. | Only promotion and a choice between a King move and castling need a move selector. |

## 15. Project Vision

The intended application will contain a dedicated Chess Infinitum rules engine and analysis engine capable of supporting:

- Accurate legal move generation.
- Position validation.
- Computer-generated moves.
- Position evaluation.
- Best move recommendations.
- Multiple analysis variations.
- Adjustable computer difficulty.
- Evaluation bars.
- Move history.
- Custom positions.
- Game review.
- Importing and exporting games.

I am also considering whether Fairy-Stockfish can be adapted to accommodate the unique Chess Infinitum mechanics or whether a dedicated engine would be more appropriate.

Fairy-Stockfish repository:
https://github.com/fairy-stockfish/Fairy-Stockfish

Custom variant documentation:
https://fairy-stockfish.github.io/custom-variants/

The technical architecture, programming language, search algorithms, and engine implementation strategy have not yet been finalized.

Accuracy of the official Chess Infinitum rules is the primary concern. Unverified mechanics are research gaps, not established rules or permission to invent variant behavior.
