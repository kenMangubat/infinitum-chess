# Chess Infinitum — Ruleset and Technical Reference

## 1. Project Context

I am developing a Chess Infinitum web application focused exclusively on position analysis and playing against a computer engine. There will be no online multiplayer functionality.

Chess Infinitum is a chess variant invented by Benjamin B. Lim Jr. (Boojie Lim) in Cebu, Philippines.

The following specification is based on the inventor's patent application, published game descriptions, historical articles, and available rules tutorials.

This is a preliminary source-based ruleset, not a fully certified official tournament rulebook. Unverified rules are explicitly identified.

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

Each player starts with 15 pieces:

- 1 King
- 1 Queen
- 2 Rooks
- 2 Knights
- 2 Bishops
- 1 Wizard
- 6 Pawns

Total starting pieces: 30.

## 4. Starting Position

The following coordinate arrangement is a provisional transcription of the reference board and requires final comparison with the official board diagram.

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
| Wizard | e9 |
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
 9  . . p b w . b p . .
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

Generally follows conventional pawn movement, subject to Chess Infinitum-specific exceptions that require further verification.

## 6. Wizard

The Wizard is an additional piece unique to Chess Infinitum.

### Documented Rules

- Each player begins with one Wizard.
- The Wizard has queen-like movement.
- It can move horizontally, vertically, and diagonally.
- The opposing king cannot capture the Wizard.
- The Wizard can threaten and capture the opposing king, according to published game descriptions.
- Other opposing pieces can capture the Wizard, according to secondary sources.
- The Wizard can benefit from friendly Infinitum squares.
- Pawns cannot promote into Wizards, according to the published game description.

### Rules Requiring Verification

- Whether the Wizard has any additional movement capabilities beyond queen-like movement.
- Whether the Wizard can jump over intervening pieces under special circumstances.
- Whether any additional capture restrictions apply.
- Whether Wizard immunity interacts differently with Infinitum square mechanics.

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

These coordinates remain subject to verification against the official board diagram.

### 7.1. Enhanced Mobility

According to the published game description, a piece occupying its friendly Infinitum area gains additional movement capabilities based on the vacant squares within that area.

The piece can potentially perform its normal movement pattern as though it were positioned on another unoccupied square within the same Infinitum area.

Its actual starting square also remains a possible movement origin.

### 7.2. Occupancy

When only one piece occupies the friendly Infinitum area:

- The piece has its actual movement origin.
- Three additional vacant movement origins are potentially available.

When two squares are occupied:

- Two vacant additional origins remain.

When three squares are occupied:

- One vacant additional origin remains.

When all four squares are occupied:

- No additional vacant movement origins remain.

### 7.3. Enemy Occupation

According to secondary descriptions:

- Enemy pieces occupying an Infinitum square reduce the available vacant movement origins.
- A piece entering the opponent's Infinitum area does not receive the opponent's special movement benefits.

### 7.4. Example

A White rook occupying f2 may potentially generate rook movement from:

- f2, its actual position.
- e2, if vacant.
- e3, if vacant.
- f3, if vacant.

This describes the general mechanic, not a fully verified legal-move algorithm.

### 7.5. Historically Reported Maximum Mobility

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

### 7.6. Unverified Infinitum Edge Cases

- Whether virtual movement origins require an unobstructed path from the actual square.
- Whether pieces can capture other pieces within their friendly Infinitum area using enhanced movement.
- Whether pieces can reposition within the Infinitum area without leaving it.
- Whether the actual starting square becomes vacant during virtual-origin move calculation.
- Whether pawns receive enhanced movement in the same manner as other pieces.
- Whether a single move can involve multiple Infinitum areas.
- How enhanced movement affects attack detection and king safety.
- Whether occupancy restrictions differ depending on piece type.

## 8. Pawn Rules

### Documented Information

- Each player starts with six pawns.
- Pawns use a staggered starting formation.
- Pawns move strictly one square straight forward at a time (no 2-square first move and no *en passant* under the base ruleset) and capture one square diagonally forward.
- Pawn promotion exists.
- Promotion into a Wizard is prohibited according to secondary sources.

### Optional House Rules & Rules Requiring Official Verification

- Optional club/house-rule variation: allowing a double step from the 4th rank (rank 4 for White, rank 7 for Black) or from a starting pawn square (disabled by default in the app).
- Whether pawns can move backward under Infinitum mechanics.
- Whether pawns can use virtual origins for forward movement.
- Whether pawns can use virtual origins for diagonal captures.
- Whether pawn movement changes inside the opponent's Infinitum area.

## 9. Pawn Promotion

Published secondary descriptions mention promotion upon reaching the ninth or tenth rank.

Promotion to a Wizard is prohibited according to those descriptions.

The irregular board geometry suggests that promotion may occur upon reaching the final playable square of the relevant file. However, this interpretation is not officially verified.

### Potential White Promotion Squares

- a9
- b9
- c10
- d10
- e10
- f10
- g10
- h10
- i9
- j9

### Potential Black Promotion Squares

- a2
- b2
- c1
- d1
- e1
- f1
- g1
- h1
- i2
- j2

These promotion boundaries are inferred from the board geometry and must not be treated as confirmed official rules.

The conventional promotion choices would be:

- Queen
- Rook
- Bishop
- Knight

The complete list of permitted promotion pieces still requires official verification.

## 10. Castling

A historical article published by Frank Pestaño in 2005 describes five castling configurations in Chess Infinitum.

There are two kingside configurations and three queenside configurations.

### White Castling Destinations

| Configuration | King destination | Rook destination |
|---|---|---|
| Kingside 1 | h1 | g1 |
| Kingside 2 | g1 | f1 |
| Queenside 1 | c1 | d1 |
| Queenside 2 | d1 | e1 |
| Queenside 3 | e1 | f1 |

### Black Castling Destinations

The corresponding Black destinations would be:

| Configuration | King destination | Rook destination |
|---|---|---|
| Kingside 1 | h10 | g10 |
| Kingside 2 | g10 | f10 |
| Queenside 1 | c10 | d10 |
| Queenside 2 | d10 | e10 |
| Queenside 3 | e10 | f10 |

Black's destinations are inferred by symmetry.

### Unverified Castling Conditions

- Whether all five configurations remain valid under current tournament rules.
- Whether the king and rook must never have moved previously.
- Whether all intervening squares must be vacant.
- Whether castling is allowed while the king is under attack.
- Whether the king can castle through attacked squares.
- Whether the king can castle into an attacked square.
- Whether the presence of the Wizard affects castling.
- Whether Infinitum square attacks affect castling eligibility.

## 11. Winning Conditions

Published game descriptions identify capturing the opponent's king as the objective of Chess Infinitum.

The Wizard's immunity from capture by the opposing king is a documented mechanic.

### Rules Requiring Verification

- Whether conventional checkmate immediately ends the game.
- Whether the game must continue until the king is physically captured.
- Whether a player can ignore a check.
- Whether a king can voluntarily move into an attacked square.
- Whether two opposing kings can occupy adjacent squares.
- Whether kings can capture each other.
- Whether resignation immediately ends the game.
- Tournament timeout and time-forfeit conditions.

King capture and conventional checkmate are different game-ending mechanisms. The exact official implementation remains unresolved.

## 12. Draw Conditions

Published game descriptions mention the existence of stalemate, repetition, and move-count-based draws.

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

### Reference 3 — Chess Infinitum Rules Video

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

## 14. Current Verification Status

### Documented Core Mechanics

- Modified 92-square board.
- Six pawns per player.
- Additional Wizard piece.
- Queen-like Wizard movement.
- Wizard immunity from capture by the opposing king.
- Special Infinitum areas that enhance piece mobility.

### Secondary or Historically Documented Mechanics

- Infinitum occupancy restrictions.
- Friendly-only Infinitum benefits.
- Five castling configurations.
- King capture objective.
- Promotion restrictions.
- Existence of draw conditions.

### Unresolved Mechanics

- Exact official starting-position coordinates.
- Complete legal move generation rules.
- Infinitum movement edge cases.
- Pawn double-step rules.
- En passant.
- Exact promotion boundaries.
- Castling eligibility conditions.
- King safety and check restrictions.
- Exact victory conditions.
- Exact draw thresholds.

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
