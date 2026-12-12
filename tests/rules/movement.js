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
assert.equal([...diagram].filter(p => p !== "#").length, 92);
assert.equal([...diagram].filter(p => /[a-z]/i.test(p)).length, 30);
assert.throws(() => new AnalysisLine({ ...initialPosition(), cells: diagram.replace("#", ".") }));
assert.throws(() => new AnalysisLine({ ...initialPosition(), cells: diagram.replace("k", ".") }));

// Legal tree counts recorded from the original JS implementation before the C++ port.
function perft(position, depth) {
  const moves = legalMoves(position);
  if (depth === 1) return moves.length;
  return moves.reduce((sum, move) => sum + perft(applyMove(position, move), depth - 1), 0);
}
assert.deepEqual([1, 2, 3].map(depth => perft(initialPosition(), depth)), [35, 1190, 48468]);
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

// Wizard King-immunity, check delivery (direct + Infinitum-projected), and check legality.
game = fixture({ e2: "w", d2: "R" });
assert.equal(game.inCheck, true);
assert.ok(!has(game, "f1", "e2")); // King cannot capture Wizard
assert.ok(has(game, "d2", "e2"));  // Rook can capture Wizard to resolve check
assert.ok(has(game, "f1", "g1"));  // King can step out of check
game = fixture({ e8: "w", a3: "R", a5: "R" });
assert.equal(game.inCheck, true);  // Projected check via empty f8 along f-file
assert.ok(!has(game, "a3", "a4")); // Cannot ignore check
assert.ok(has(game, "a5", "f5"));  // Blocking the projected check is legal
assert.ok(!has(fixture({ e9: "r" }), "f1", "e1")); // King cannot walk into check
assert.ok(!has(fixture({ f8: "r", f3: "R" }), "f3", "a3")); // Pinned rook cannot expose King

// Friendly Infinitum zones: all pieces, normal pattern from virtual origin, actual square occupied, no chaining.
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
assert.ok(!has(fixture({ f2: "r" }, "Black"), "f2", "e6"));          // Enemy zone gives no boost
assert.ok(has(fixture({ f9: "r" }, "Black"), "f9", "e5"));           // Black friendly zone works
assert.ok(has(fixture({ f2: "R", e3: "p" }), "f2", "e3"));           // Virtual capture inside friendly zone
assert.ok(has(fixture({ f2: "N", a5: "R" }), "f2", "c4"));
assert.ok(!has(fixture({ f2: "N", a5: "R" }), "f2", "e3")); // Knight cannot reach e3 via knight movement
assert.ok(!has(fixture({ f2: "N", a5: "R" }), "f2", "d6")); // Virtual origins never chain
assert.ok(has(fixture({ f2: "W" }), "f2", "e7"));
assert.ok(has(fixture({ f2: "P" }), "f2", "e4"));
assert.ok(has(fixture({ f1: ".", f2: "K", a5: "R" }), "f2", "d4"));

// Pawns: strictly 1-step forward, diagonal capture, promotion on final playable square (never Wizard).
game = fixture({ e4: "P", f5: "p" });
assert.ok(has(game, "e4", "e5") && has(game, "e4", "f5") && !has(game, "e4", "e6") && !has(game, "e4", "e3"));
for (const file of "abcdefghij") {
  for (const side of ["White", "Black"]) {
    const white = side === "White";
    const edge = "abij".includes(file);
    const rank = white ? (edge ? 9 : 10) : (edge ? 2 : 1);
    const target = file + rank;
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

// Five castling configurations (White & Black) + strict check/attack safety.
for (const rank of [1, 10]) {
  const white = rank === 1;
  const side = white ? "White" : "Black";
  const rook = white ? "R" : "r";
  const king = white ? "K" : "k";
  for (const [id, k, r] of [["K1", "h", "g"], ["K2", "g", "f"], ["Q1", "c", "d"], ["Q2", "d", "e"], ["Q3", "e", "f"]]) {
    game = fixture({ ["c" + rank]: rook, ["h" + rank]: rook }, side);
    if (id === "K2" || id === "Q3") assert.equal(game.choices(at("f" + rank), at(k + rank)).length, 2);
    play(game, "f" + rank, k + rank, id);
    assert.equal(game.current.cells[at(k + rank)], king);
    assert.equal(game.current.cells[at(r + rank)], rook);
    assert.ok(game.current.castled.includes(side));
    assert.equal(game.current.quiet, 1);
    game.go(0);
    assert.ok(game.legal.some(m => m.castle === id));
  }
}
const castleCount = g => g.legal.filter(m => m.castle).length;
assert.equal(castleCount(fixture({ h1: "R", g1: "N" })), 0); // Blocked
assert.equal(castleCount(fixture({ c1: "R", h1: "R", e8: "r" })), 0); // Out of Infinitum-projected check
assert.equal(castleCount(fixture({ h1: "R", g5: "r" })), 0); // Through/into attacked g1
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
play(game, "d8", "c9");
assert.equal(game.current.notation, "Wc9#");
assert.equal(game.inCheck, true);
assert.match(game.current.result, /White wins · Checkmate/);
assert.equal(game.legal.length, 0);

game = fixture({ f10: ".", e10: "k", f2: "R", d8: "R", f8: "R" }, "Black");
assert.equal(game.inCheck, true);
assert.match(game.current.result, /White wins · Checkmate/);

game = fixture({ f10: ".", c10: "k", e9: "Q" }, "Black");
assert.equal(game.inCheck, false);
assert.match(game.current.result, /Draw · Stalemate/);

assert.match(fixture({}).current.result, /Insufficient material/);
assert.match(fixture({ a5: "B" }).current.result, /Insufficient material/);
assert.match(fixture({ a5: "N" }).current.result, /Insufficient material/);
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

console.log("Centralized Chess Infinitum movement, Wizard, zone, castling, promotion, checkmate, draw, and tree checks passed");
