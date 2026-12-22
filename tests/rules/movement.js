// Centralized Chess Infinitum rules regression suite, run via tests/rules/board.ps1.
const assert = require("node:assert/strict");
const at = name => (10 - Number(name.slice(1))) * 10 + "abcdefghij".indexOf(name[0]);
function fixture(extra, side = "White", state = {}) {
  const cells = diagram.replace(/[A-Za-z]/g, ".").split("");
  for (const [name, piece] of Object.entries({ f1: "K", f10: "k", ...extra })) cells[at(name)] = piece;
  return new AnalysisLine({ ...initialPosition(), cells: cells.join(""), side, ...state });
}
const has = (line, a, b) => line.choices(at(a), at(b)).length > 0;
const play = (line, a, b, option) => assert.ok(line.record(at(a), at(b), option), a + " to " + b);

// Board geometry, starting position, and validation.
assert.deepEqual(friendlyZoneSquares("White").map(squareName), ["e2", "f2", "e3", "f3"]);
assert.deepEqual(friendlyZoneSquares("Black").map(squareName), ["e8", "f8", "e9", "f9"]);
assert.equal([...diagram].filter(p => p !== "#").length, 92);
assert.equal([...diagram].filter(p => /[a-z]/i.test(p)).length, 30);
assert.throws(() => new AnalysisLine({ ...initialPosition(), cells: diagram.replace("#", ".") }));
assert.throws(() => new AnalysisLine({ ...initialPosition(), cells: diagram.replace("k", ".") }));

// Pure King-Capture perft(1..3) from starting position (all pseudo-legal replies allowed; castling retains safety).
function perft(position, depth) {
  const moves = legalMoves(position);
  if (depth === 1) return moves.length;
  return moves.reduce((sum, move) => sum + perft(applyMove(position, move), depth - 1), 0);
}
for (const first of ["White", "Black"]) {
  for (const wizards of [true, false]) {
    const start = initialPosition({ first, wizards });
    assert.equal(start.side, first);
    for (const [name, piece] of [["f2","W"],["f9","w"]])
      assert.equal(start.cells[at(name)], wizards ? piece : ".");
    assert.equal(start.cells[at("e9")], ".");
    assert.equal([...start.cells].filter(p => /[A-Z]/i.test(p)).length, wizards ? 30 : 28);
    assert.deepEqual([1, 2, 3].map(depth => perft(start, depth)),
      wizards ? [41, 1681, 76695] : [33, 1089, 39623]);
  }
}
for (let i = 0; i < 100; ++i) {
  const name = squareName(i);
  assert.equal(squareIndex(name), /^[abij](1|10)$/.test(name) ? -1 : i);
}
for (const invalid of ["a0", "f11", "j01", "k6", "a 9", "e2x", null]) assert.equal(squareIndex(invalid), -1);
assert.throws(() => new AnalysisLine({ ...initialPosition(), cells: diagram.replace("R","W") }));
assert.throws(() => new AnalysisLine(initialPosition({ first: "unknown" })));
assert.throws(() => applyMove(initialPosition(), {from:82, to:42}), /Illegal/);
const blackFirst = new AnalysisLine(initialPosition({ first: "Black", wizards: false }));
play(blackFirst, "c9", "c6");
play(blackFirst, "g3", "g5");
assert.equal(blackFirst.variationPgn(blackFirst.node.id), "1... c6 2. g5");

const root = initialPosition();
const beforeSearch = JSON.stringify(root);
for (const m of legalMoves(root)) {
  assert.equal(core.encode(m) & 255, m.from);
  assert.equal(applyMove(root, m).side, "Black");
}
assert.equal(JSON.stringify(root), beforeSearch);

// The search updates its occupancy masks incrementally. Compare the next
// legal moves directly in WASM with a fresh load after every kind of change.
for (const game of [
  new AnalysisLine(), fixture({ c1:"R", h1:"R" }), fixture({ c9:"P", d10:"r" }),
  fixture({ e2:"W", f5:"r" }), fixture({ b8:"P", a9:"n" }),
  fixture({ e9:"w", f6:"B", h10:"r" }, "Black")
]) {
  for (const m of game.legal) {
    const child = core.apply(game.current, m);
    const count = core.api.legal();
    const incremental = Array.from(new Uint32Array(core.api.memory.buffer, core.api.output(), count));
    assert.deepEqual(incremental, core.moves(child).map(core.encode));
  }
}

// Starting play, short algebraic notation, history navigation, and branching.
let game = new AnalysisLine();
assert.equal(game.record(34, 44), false); // Black cannot move on White's turn
assert.equal(game.record(64, 0), false);  // Non-playable square
assert.equal(game.record(64, 65), false); // Illegal sideways pawn move
play(game, "e4", "e5");
assert.equal(game.current.notation, "e5");
play(game, "f7", "f6");
play(game, "e5", "f6");
assert.equal(game.current.notation, "exf6");
assert.equal(game.current.cells[45], "P");
game.go(2);
assert.equal(game.current.cells[45], "p");
game.go(0);
assert.equal(game.current.cells, diagram);
game.go(game.last);
assert.equal(game.current.cells[45], "P");
game.go(-1);
assert.equal(game.cursor, 3);
game.go(0);
play(game, "f2", "f3");
assert.equal(game.current.notation, "Wf3");
assert.equal(game.last, 1);
play(game, "d10", "c8");
assert.equal(game.current.notation, "Nc8");
assert.equal(referenceBoard.rows.join(""), diagram);

// Piece movement, captures, obstruction, and non-playable corner boundaries.
game = fixture({ a2: "R", a5: "p", c2: "P", e5: "B", d6: "P", j8: "N" });
assert.ok(has(game, "a2", "a5") && !has(game, "a2", "a6") && !has(game, "a2", "c2"));
assert.ok(!has(game, "a2", "a1") && !has(game, "a2", "j3") && !has(game, "j8", "b8"));
assert.ok(has(game, "j8", "h9") && !has(game, "j8", "i10"));
assert.ok(has(game, "e5", "h8") && !has(game, "e5", "c7"));

// Wizard King-immunity, King-Capture victory (ignoring check, stepping into attack, pinned piece taking King).
game = fixture({ e2: "w", d2: "R" });
assert.equal(game.inCheck, true);
assert.ok(!has(game, "f1", "e2")); // King still cannot capture Wizard
assert.ok(has(game, "d2", "e2"));  // Rook can capture Wizard
assert.ok(has(game, "f1", "g1"));  // Black Wizard cannot project from White's Magic Square e2
assert.match(fixture({ f10: ".", c10: "k", d8: "W" }).current.result || "", /^$/);

// Ignoring projected check is legal; opponent then captures the King to win immediately.
game = fixture({ e8: "w", a3: "R", a5: "R" });
assert.equal(game.inCheck, true);  // Projected attack via empty f8 along f-file
assert.ok(has(game, "a3", "a4"));  // Ignoring check is legal under King-Capture
assert.ok(has(game, "a5", "f5"));  // Blocking is also legal
play(game, "a3", "a4");            // White misses the threat
assert.ok(has(game, "e8", "f1"));  // Black Wizard can capture White's King via empty f8
play(game, "e8", "f1");
assert.equal(game.current.notation, "Wxf1");
assert.match(game.current.result, /Black wins · King captured/);
assert.equal(game.legal.length, 0);

// King may step onto an attacked square or adjacent to the opposing King and be captured.
assert.ok(has(fixture({ e9: "r" }), "f1", "e1"));
game = fixture({ f1: ".", f10: ".", e5: "K", e7: "k", a5: "P" });
play(game, "e5", "e6");            // Adjacent to Black King
play(game, "e7", "e6");            // Black King captures White King
assert.equal(game.current.notation, "Kxe6");
assert.match(game.current.result, /Black wins · King captured/);

// Pinned piece may legally move and may capture the opposing King to claim immediate victory
// (even if its own King is attacked with no other escape, it is NOT checkmate).
assert.ok(has(fixture({ f8: "r", f3: "R" }), "f3", "a3"));
game = fixture({ f8: "r", f5: "Q", f10: ".", c5: "k" }); // White Queen on f5 is pinned to Kf1 by Rf8
assert.ok(has(game, "f5", "c5"));
play(game, "f5", "c5");
assert.equal(game.current.notation, "Qxc5");
assert.match(game.current.result, /White wins · King captured/);
assert.equal(game.legal.length, 0);

// Even when White's King on c1 is surrounded and attacked by Re1, White's pinned/unpinned piece taking Black's King avoids checkmate and wins.
game = fixture({ f1: ".", c1: "K", e1: "r", d2: "r", c3: "r", b2: "r", f10: ".", a5: "k", a2: "R" });
assert.equal(game.current.result, undefined);
play(game, "a2", "a5");
assert.match(game.current.result, /White wins · King captured/);

// Exact reported game: 1. e5 Ne8 2. Ne2 Qe9 3. O-O O-O-O 4. Wa8 Ba6 5. Wc10 is immediate Checkmate.
game = new AnalysisLine();
for (const m of [["e4","e5"], ["d10","e8"], ["g1","e2"], ["e10","e9"],
  ["f1","g1","K2"], ["f10","d10","Q2"], ["f2","a8"], ["d9","a6"], ["a8","c10"]]) play(game, ...m);
assert.equal(game.current.notation, "Wc10");
assert.match(game.current.result, /White wins · Checkmate/);
assert.equal(game.legal.length, 0);

// Only the owning side's non-pawns project in their own cluster. Physical occupancy blocks, no chaining.
game = fixture({ f2: "R" });
assert.ok(has(game, "f2", "e6") && has(game, "f2", "e3"));
assert.equal(game.choices(at("f2"), at("f6"))[0].virtual, false);
assert.equal(game.choices(at("f2"), at("e2"))[0].virtual, false);
assert.equal(game.choices(at("f2"), at("e6"))[0].virtual, true);
assert.equal(game.choices(at("f2"), at("e3"))[0].virtual, true);
play(game, "f2", "e6");
assert.equal(game.current.cells[at("f2")], ".");
assert.equal(game.side, "Black");
assert.ok(!has(fixture({ f2: "R", e2: "P", e3: "p" }), "f2", "e6")); // Both e2 & e3 occupied
assert.ok(has(fixture({ f2: "R", e2: "P" }), "f2", "e6"));           // e3 still vacant
assert.ok(!has(fixture({ f2: "R", e2: "P", e3: "P", f3: "P" }), "f2", "e6")); // Full zone
assert.ok(!has(fixture({ f2: "r" }, "Black"), "f2", "e6"));          // Black cannot use White's Magic Squares
assert.ok(has(fixture({ f9: "r" }, "Black"), "f9", "e5"));           // Black friendly zone works
assert.ok(has(fixture({ f2: "R", e3: "p" }), "f2", "e3"));           // Virtual capture inside friendly zone
assert.ok(has(fixture({ f2: "N", a5: "R" }), "f2", "c4"));
assert.ok(!has(fixture({ f2: "N", a5: "R" }), "f2", "e3")); // Knight cannot reach e3 via knight movement
assert.ok(!has(fixture({ f2: "N", a5: "R" }), "f2", "d6")); // Virtual origins never chain
assert.ok(has(fixture({ f2: "W" }), "f2", "e7"));
assert.ok(!has(fixture({ f2: "P" }), "f2", "e4"));
assert.ok(has(fixture({ f1: ".", f2: "K", a5: "R" }), "f2", "d4"));

// Own-cluster mobility only: no remote/projected captures or projected king vulnerability.
game = fixture({ f2:"B", a5:"R" });
assert.equal(game.choices(at("f2"), at("c4"))[0].virtual, true); // From e2, opposite color.
assert.ok(!has(fixture({ f2:"B", e2:"N", e3:"P" }), "f2", "c4"));
assert.ok(!has(fixture({ f2:"B", d3:"p", e3:"P" }), "f2", "c4")); // Physical blocker.
assert.ok(!has(fixture({ f9:"N", a5:"R" }), "f9", "c7"));         // White cannot use Black's Magic Squares
assert.ok(!has(fixture({ e9:"B", a5:"R" }), "e9", "h7"));         // White cannot use Black's Magic Squares
assert.ok(!fixture({ f1:".", f2:"K", e6:"r", e3:"P" }).inCheck);
assert.ok(!fixture({ f1:".", f2:"K", e6:"r", a5:"R" }).inCheck);  // Attacking empty e3 does not check K on f2
assert.ok(!fixture({ f1:".", f9:"K", e5:"r", f10:".", j9:"k" }).inCheck); // Keep kings apart on Black's side
// Black Bb7 moving to empty f3 cannot capture White's Wizard on f2 or Knight on e3.
game = fixture({ f2:"W", e3:"N", b7:"b", f10:".", j9:"k" }, "Black");
for (const target of ["c6", "d5", "e4", "f3", "g2", "h1"]) {
  assert.equal(game.choices(at("b7"), at(target))[0].capture, null);
}
assert.ok(!has(game, "b7", "f2"));
const bf3 = game.choices(at("b7"), at("f3"));
assert.equal(bf3.length, 1);
assert.equal(bf3[0].capture, null);
assert.equal(bf3[0].captureAt, undefined);
play(game, "b7", "f3");
assert.equal(game.current.cells[at("f2")], "W");
assert.equal(game.current.cells[at("e3")], "N");
assert.equal(game.current.cells[at("f3")], "b");
assert.equal(game.current.notation, "Bf3");
// Reproduce 1. e5 Ne8 2. Ne2 Ng7 3. O-O Nf5 4. Bb4 from the reported game.
game = new AnalysisLine();
for (const move of [["e4","e5"], ["d10","e8"], ["g1","e2"], ["e8","g7"],
  ["f1","g1","K2"], ["g7","f5"], ["d2","b4"]]) play(game, ...move);
const knight = game.legal.filter(m => m.from === at("f5"));
assert.deepEqual(knight.map(m => squareName(m.to)).sort(), ["d4","d6","e3","g3","g7","h4","h6"]);
assert.deepEqual(knight.filter(m => m.capture).map(m => squareName(m.to)), ["g3"]);
assert.ok(knight.every(m => !m.virtual && m.captureAt == null));
const beforeKnight = game.current;
for (const victim of ["e2","f2"]) assert.equal(game.record(at("f5"), at("e3"), "", at(victim)), false);
play(game, "f5", "e3");
assert.equal(game.current.notation, "Ne3");
assert.equal(game.current.cells[at("e2")], "N");
assert.equal(game.current.cells[at("f2")], "W");
assert.equal(game.current.quiet, beforeKnight.quiet + 1);
game.step("previous");
assert.equal(game.current, beforeKnight);
play(game, "f5", "g3");
assert.equal(game.current.cells[at("g3")], "n");
assert.equal(game.current.cells[at("f2")], "W");

// Mirror the landing and verify an actual Wizard on the target can be taken.
game = fixture({ f9:"w", e9:"n", f6:"N", f1:".", j2:"K" });
play(game, "f6", "e8");
assert.equal(game.current.cells[at("f9")], "w");
assert.equal(game.current.cells[at("e9")], "n");
game = fixture({ e3:"W", f5:"n", f10:".", j9:"k" }, "Black");
play(game, "f5", "e3");
assert.equal(game.current.cells[at("e3")], "n");
assert.ok(!game.current.cells.includes("W"));

// Keep the Black King out of the Wizard's f-file check while testing pawn movement.
game = fixture({ f2:"W", e4:"p", f10:".", j9:"k" }, "Black");
assert.ok(has(game, "e4", "e3"));
assert.ok(!has(game, "e4", "f3"));
// Occupied Magic Square can still be captured directly on its physical square.
game = fixture({ f2:"W", e3:"P", e6:"r", f10:".", j9:"k" }, "Black");
assert.deepEqual(game.choices(at("e6"), at("e3")).map(m => m.capture), ["P"]);
assert.ok(!has(game, "e6", "e2"));

// Initial pawn strides, intermediate blockers, and first-move rights after a file change.
for (const side of ["White","Black"]) {
  const white = side === "White";
  const start = new AnalysisLine(initialPosition({ first: side }));
  for (const [file, rank, steps] of [["c",2,3],["d",3,2],["e",4,1],["f",4,1],["g",3,2],["h",2,3]]) {
    const from = at(file + (white ? rank : 11 - rank));
    const destinations = start.legal.filter(m => m.from === from && !m.capture).map(m => m.to);
    assert.deepEqual(destinations, Array.from({length:steps}, (_,i) => from + (white ? -10 : 10) * (i+1)));
  }
}
game = fixture({ c2:"P", c4:"n", h2:"P", h3:"B", d3:"P", d5:"N" });
assert.ok(has(game, "c2", "c3") && !has(game, "c2", "c4") && !has(game, "c2", "c5"));
assert.ok(!has(game, "h2", "h5") && !has(game, "d3", "d5"));
game = fixture({ c2:"P", d3:"n" });
play(game, "c2", "d3");
play(game, "f10", "g10");
assert.ok(has(game, "d3", "d4") && !has(game, "d3", "d5"));
assert.notEqual(game.current.key, repetitionKey({ ...game.current, fresh:255 }));
assert.ok(!has(fixture({ d3:"P" }, "White", {fresh:0}), "d3", "d5"));

// Each passed square is available only on the immediate reply, mirrored for Black.
for (const white of [true,false]) {
  const sq = (file, rank) => file + (white ? rank : 11-rank);
  const us = white ? "P" : "p", them = white ? "p" : "P";
  for (const [file, start, end, adjacent] of [["c",2,5,"d"],["h",2,4,"g"],["d",3,5,"c"]]) {
    const pieces = { [sq(file,start)]:us };
    for (let r = start+2; r <= end; ++r) pieces[sq(adjacent,r)] = them;
    game = fixture(pieces, white ? "White" : "Black");
    play(game, sq(file,start), sq(file,end));
    const jumped = game.current;
    assert.equal(jumped.epSteps, end-start);
    assert.notEqual(jumped.key, repetitionKey({ ...jumped, epPawn:0, epSteps:0 }));
    assert.equal(game.legal.filter(m => m.enPassant).length, end-start-1);
    for (let r = start+2; r <= end; ++r) {
      const from = sq(adjacent,r), to = sq(file,r-1);
      const move = game.choices(at(from), at(to))[0];
      assert.ok(move.enPassant && move.capture === us && !move.virtual);
      assert.equal(move.captureAt, at(sq(file,end)));
      play(game, from, to);
      assert.equal(game.current.cells[move.captureAt], ".");
      assert.equal(game.current.cells[at(to)], them);
      assert.equal(game.current.epSteps, 0);
      game.step("previous");
      assert.equal(game.current, jumped);
    }
    play(game, sq("f",10), sq("g",10));
    assert.equal(game.current.epSteps, 0);
    play(game, sq("f",1), sq("g",1));
    assert.ok(!game.legal.some(m => m.enPassant));
  }
}
game = fixture({ c2:"P", d5:"p", d1:"R", f10:".", d10:"k" });
play(game, "c2", "c5"); // Under King-Capture, even a pinned pawn retains legal en passant interception.
assert.equal(game.current.epSteps, 3);
assert.ok(has(game, "d5", "c4"));
play(game, "d5", "c4");
assert.equal(game.current.cells[at("c5")], ".");
assert.ok(has(game, "d1", "d10")); // White Rook can then capture the exposed Black King.

// Center pawns, diagonal captures and final playable squares (never Wizard).
game = fixture({ e4: "P", f5: "p" });
assert.ok(has(game, "e4", "e5") && has(game, "e4", "f5") && !has(game, "e4", "e6") && !has(game, "e4", "e3"));
for (const file of "abcdefghij") {
  for (const side of ["White", "Black"]) {
    const white = side === "White";
    const edge = "abij".includes(file);
    const rank = white ? (edge ? 9 : 10) : (edge ? 2 : 1);
    const target = file + rank;
    for (let r = 1; r <= 10; r++) {
      assert.equal(isPromotionSquare(at(file + r), side), r === rank);
    }
    const source = file + (rank + (white ? -1 : 1));
    game = fixture({ f1: ".", f10: ".", d5: "K", g6: "k", [source]: white ? "P" : "p" }, side);
    assert.deepEqual(game.choices(at(source), at(target)).map(m => m.promotion), ["Q", "R", "B", "N"]);
    for (const invalid of ["K", "W", ""]) assert.equal(game.record(at(source), at(target), invalid), false);
    play(game, source, target, "N");
    assert.equal(game.current.cells[at(target)], white ? "N" : "n");
  }
}
game = fixture({ b8: "P", c9: "r", a9: "q" });
play(game, "b8", "a9", "R");
assert.equal(game.current.notation, "bxa9=R");

// Three castling variations: short (f1-g1/h1-f1), normal long (f1-d1/c1-e1), and e-file long (f1-e1/c1-f1), mirrored on rank 10.
for (const rank of [1, 10]) {
  const white = rank === 1;
  const side = white ? "White" : "Black";
  const rook = white ? "R" : "r";
  const king = white ? "K" : "k";
  for (const [id, k, r, count, notation] of [
    ["K2", "g", "f", 2, "O-O"],
    ["Q2", "d", "e", 1, "O-O-O"],
    ["Q3", "e", "f", 2, "O-O-O(e)"]
  ]) {
    game = fixture({ ["c" + rank]: rook, ["h" + rank]: rook }, side);
    assert.deepEqual(game.legal.filter(m => m.castle).map(m => m.castle), ["K2", "Q2", "Q3"]);
    assert.equal(game.choices(at("f" + rank), at(k + rank)).length, count);
    play(game, "f" + rank, k + rank, id);
    assert.equal(game.current.cells[at(k + rank)], king);
    assert.equal(game.current.cells[at(r + rank)], rook);
    assert.equal(game.current.cells[at((id[0] === "K" ? "h" : "c") + rank)], ".");
    assert.ok(game.current.castled.includes(side));
    assert.equal(game.current.notation, notation);
    assert.equal(game.current.quiet, 1);
    game.go(0);
    assert.ok(game.legal.some(m => m.castle === id));
  }
}
const castleCount = g => g.legal.filter(m => m.castle).length;
assert.equal(castleCount(fixture({ h1: "R", g1: "N" })), 0); // Blocked kingside
assert.equal(castleCount(fixture({ c1: "R", d1: "N" })), 0); // Blocked queenside (blocks both Q2 and Q3)
assert.equal(castleCount(fixture({ c1: "R", e1: "Q" })), 0); // Blocked queenside (blocks both Q2 and Q3)
assert.equal(castleCount(fixture({ c1: "R", h1: "R", e8: "r" })), 0); // Out of Infinitum-projected check
assert.equal(castleCount(fixture({ h1: "R", g5: "r" })), 0); // Into attacked g1
assert.equal(castleCount(fixture({ c1: "R", e5: "r" })), 0); // Attacked e1 blocks both Q2 (through) and Q3 (into)
// Attacked d1 blocks Q2 (Kd1), while Q3 (Ke1/Rf1) remains legal because King never touches d1.
assert.deepEqual(fixture({ c1: "R", d5: "r" }).legal.filter(m => m.castle).map(m => m.castle), ["Q3"]);
assert.equal(castleCount(fixture({ c1: "R", f8: "r", f4: "P" })), 0); // Magic-Square-projected attack on e1 blocks both Q2 and Q3
assert.equal(castleCount(fixture({ c10: "r", e5: "R" }, "Black")), 0); // Black attacked e10 blocks both Q2 and Q3
assert.deepEqual(fixture({ c10: "r", d5: "R" }, "Black").legal.filter(m => m.castle).map(m => m.castle), ["Q3"]);
game = fixture({ c1: "R", h1: "R", h5: "r" });
assert.ok(!game.legal.some(m => m.castle === "K1") && game.legal.some(m => m.castle === "K2"));
for (const source of ["h", "f"]) {
  game = fixture({ h1: "R" });
  play(game, source + "1", source + "2");
  play(game, "f10", "g10");
  play(game, source + "2", source + "1");
  play(game, "g10", "f10");
  assert.equal(castleCount(game), 0);
  assert.notEqual(game.current.key, game.positions[0].key);
}

// Checkmate (Wizard immunity + Infinitum-projected checkmate), Stalemate, Insufficient material, Repetition, 50-move, Agreement.
game = fixture({ f10: ".", c10: "k", d8: "W" });
play(game, "d8", "c9"); // No OTB "+"/"#" check suffix, and immediate Checkmate
assert.equal(game.current.notation, "Wc9");
assert.equal(game.inCheck, true);
assert.match(game.current.result, /White wins · Checkmate/);
assert.equal(game.legal.length, 0);

game = fixture({ f10: ".", e10: "k", f2: "R", d8: "R", f8: "R" }, "Black");
assert.equal(game.inCheck, true);
assert.match(game.current.result, /White wins · Checkmate/);

// Stalemate: not in check and zero safe or King-capturing moves exist.
game = fixture({ f10: ".", c10: "k", e9: "Q" }, "Black");
assert.equal(game.inCheck, false);
assert.match(game.current.result, /Draw · Stalemate/);
game = fixture({ f10: ".", a2: "k", a3: "p", b3: "p", b2: "p" }, "Black");
assert.equal(game.inCheck, false);
assert.match(game.current.result, /Draw · Stalemate/);
assert.equal(game.legal.length, 0);

assert.match(fixture({}).current.result, /Insufficient material/);
for (const [piece, source, king] of [["B","d1","b3"], ["N","g1","a2"]]) {
  // Single minor piece checks via its own Magic Square and covers every escape -> Checkmate.
  game = fixture({ f1:".", f10:".", c1:"k", [king]:"K", [source]:piece });
  assert.ok(!game.current.result);
  play(game, source, "e2");
  assert.match(game.current.result, /Checkmate/);
}
assert.equal(fixture({ a5: "P" }).current.result, undefined);
assert.equal(fixture({ a5: "W" }).current.result, undefined);

game = fixture({ a5: "R" });
for (let i = 0; i < 2; i++) {
  play(game, "f1", "g1"); play(game, "f10", "g10");
  play(game, "g1", "f1"); play(game, "g10", "f10");
}
assert.match(game.current.result, /Threefold/);
game.go(4);
assert.ok(!game.current.result);

game = fixture({ a5: "R" }, "White", { quiet: 99 });
play(game, "a5", "a6");
assert.match(game.current.result, /Fifty/);
game = fixture({ a5: "R", a6: "n" }, "White", { quiet: 99 });
play(game, "a5", "a6");
assert.equal(game.current.quiet, 0);

game = fixture({ a5: "R" });
assert.equal(game.agreeDraw(true, false), false);
assert.equal(game.agreeDraw(true, true), true);
assert.equal(game.legal.length, 0);

// UNVERIFIED: Only a confirmed local bot resignation can end the live position.
const localGame = { allowResignation: true };
assert.equal(game.resign("White", localGame), false);
for (const side of ["White", "Black"]) {
  game = new AnalysisLine();
  assert.equal(game.resign(side), false);
  assert.equal(game.resign("unknown", localGame), false);
  const opening = game.legal[0];
  assert.ok(game.record(opening.from, opening.to));
  game.step("first");
  assert.equal(game.resign(side, localGame), false);
  game.step("last");
  assert.equal(game.resign(side, localGame), true);
  assert.equal(game.current.result, opposite(side) + " wins · Resignation");
  assert.equal(game.legal.length, 0);
  assert.equal(game.agreeDraw(true, true), false);
  game.step("first");
  assert.ok(game.legal.length);
  game.step("last");
  assert.equal(game.legal.length, 0);
}

// Disambiguation & Lichess-style move tree / context-menu operations.
game = fixture({ c5: "R", g5: "R" });
play(game, "c5", "e5");
assert.equal(game.current.notation, "Rce5");
game = fixture({ c4: "R", c7: "R" });
play(game, "c4", "c6");
assert.equal(game.current.notation, "R4c6");

game = new AnalysisLine();
play(game, "e4", "e5");
const m1 = game.node.id;
game.goNode(0);
play(game, "c2", "c3");
const v1 = game.node.id;
game.goNode(0);
play(game, "h2", "h3");
const v2 = game.node.id;
assert.equal(game.isMainLine(m1), true);
assert.equal(game.isMainLine(v1), false);
assert.equal(game.canPromote(v1), false);
assert.equal(game.canPromote(v2), true);
assert.equal(game.promoteVariation(v2), true);
assert.equal(game.root.children[1].id, v2);
assert.equal(game.makeMainLine(v1), true);
assert.equal(game.isMainLine(v1), true);
assert.equal(game.root.children[0].id, v1);
assert.equal(game.variationPgn(m1), "1. e5");
assert.equal(game.deleteFrom(v2), true);
assert.equal(game.root.children.length, 2);
assert.equal(game.deleteFrom(v1), true);
assert.equal(game.root.children.length, 1);

// Unlimited multi-premove chaining and strict WASM-legal resolution/cancellation.
game = new AnalysisLine();
play(game, "e4", "e5"); // Black's turn; White queues a long chain of 7 premoves
const chain = [
  { from: at("c2"), to: at("c5"), choice: "" },
  { from: at("c5"), to: at("c6"), choice: "" },
  { from: at("c6"), to: at("c7"), choice: "" },
  { from: at("c7"), to: at("c8"), choice: "" },
  { from: at("c8"), to: at("c9"), choice: "" },
  { from: at("c9"), to: at("c10"), choice: "Q" },
  { from: at("c10"), to: at("f10"), choice: "" }
];
for (let i = 0; i < chain.length; ++i) {
  const opts = premoveOptions(game.current, chain[i].from, chain[i].to, chain.slice(0, i), "White");
  assert.ok(opts.some(m => (m.castle || m.promotion || "") === chain[i].choice), "Chain premove #" + i);
}
const virtualEnd = premoveBoard(game.current, chain, "White");
assert.equal(virtualEnd.cells[at("f10")], "Q");
assert.equal(virtualEnd.cells[at("c2")], ".");

// Non-playable corner boundaries, Magic Square non-pawn premoves, and castling premoves.
const zonePos = fixture({ f2: "R", e2: "P", a2: "R", c1: "R", h1: "R" }).current;
assert.ok(premoveOptions(zonePos, at("f2"), at("e6"), [], "White").length > 0);  // Rook Magic Square projection
assert.equal(premoveOptions(zonePos, at("e2"), at("f3"), [], "White").length, 1); // Pawn diagonal premove only (not Magic Square forward)
assert.equal(premoveOptions(zonePos, at("e2"), at("f4"), [], "White").length, 0); // Pawns get no Magic Square projection
assert.equal(premoveOptions(zonePos, at("a2"), at("a1"), [], "White").length, 0); // Non-playable corner
assert.equal(premoveOptions(zonePos, at("f1"), at("g1"), [], "White").length, 2); // King step + K2 castle
assert.equal(premoveOptions(zonePos, at("f1"), at("h1"), [], "White")[0].castle, "K2");
assert.equal(premoveOptions(zonePos, at("f1"), at("d1"), [], "White")[0].castle, "Q2");
assert.deepEqual(premoveOptions(zonePos, at("f1"), at("c1"), [], "White").map(m => m.castle), ["Q2", "Q3"]);
assert.equal(premoveOptions(zonePos, at("f1"), at("e1"), [], "White").length, 2); // King step + Q3 castle

// Legal premove executes; captured piece, Wizard immunity, or ended game stops the premove.
game = new AnalysisLine();
play(game, "e4", "e5");
play(game, "f7", "f6");
const legalPre = resolvePremove(game.legal, { from: at("g1"), to: at("f3"), choice: "" });
assert.ok(legalPre && legalPre.from === at("g1") && legalPre.to === at("f3"));

// Under King-Capture, unrelated premove while attacked is legal (OTB risk!), while King capture ends the game and stops premoves.
game = fixture({ a5: "R", f8: "r" }, "White");
assert.ok(resolvePremove(game.legal, { from: at("a5"), to: at("a6"), choice: "" }));
play(game, "a5", "a6");
play(game, "f8", "f1");
assert.equal(resolvePremove(game.legal, { from: at("a6"), to: at("a7"), choice: "" }), null);

// Bot captures premoved piece -> premove from that square must fail and stop queue.
game = fixture({ a5: "r", d5: "R" }, "White"); // White's piece on a5 was replaced by Black rook
assert.equal(resolvePremove(game.legal, { from: at("a5"), to: at("a6"), choice: "" }), null);

// Wizard King-immunity -> King premove onto opposing Wizard must fail.
game = fixture({ e2: "w", a5: "R" }, "White");
assert.equal(resolvePremove(game.legal, { from: at("f1"), to: at("e2"), choice: "" }), null);

console.log("Centralized Chess Infinitum movement, King-Capture, Wizard, zone, castling, promotion, draw, tree, and premove checks passed");
