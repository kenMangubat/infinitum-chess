// UNVERIFIED: v0.1 regression fixtures, run via board.ps1.
const assert = require("node:assert/strict");
const v01 = createRules(true);
const at = name => (10 - Number(name.slice(1))) * 10 + "abcdefghij".indexOf(name[0]);
function fixture(extra, side = "White", overrides = {}, state = {}) {
  const cells = diagram.replace(/[A-Za-z]/g, ".").split("");
  for (const [name, piece] of Object.entries({f1:"K", f10:"k", ...extra})) cells[at(name)] = piece;
  return new AnalysisLine(createRules(true, overrides), { ...initialPosition(), cells:cells.join(""), side, ...state });
}
const has = (line, a, b) => line.choices(at(a), at(b)).length > 0;
const play = (line, a, b, option) => assert.ok(line.record(at(a), at(b), option), a + " to " + b);

assert.equal([...diagram].filter(p => p !== "#").length, 92);
assert.equal([...diagram].filter(p => /[a-z]/i.test(p)).length, 30);
assert.equal(new AnalysisLine().record(64,54), false);
assert.ok(Object.values(createRules(false, v01)).every(v => !v));
assert.equal(v01.enPassant, false);
assert.throws(() => new AnalysisLine(v01, { ...initialPosition(), cells:diagram.replace("#",".") }));
assert.throws(() => new AnalysisLine(v01, { ...initialPosition(), cells:diagram.replace("k",".") }));
let game = new AnalysisLine(v01);
assert.equal(game.record(34,44), false);
assert.equal(game.record(64,0), false);
assert.equal(game.record(64,65), false);
play(game,"e4","e5");
assert.equal(game.current.notation,"e5");
play(game,"f7","f6");
play(game,"e5","f6");
assert.equal(game.current.notation,"exf6");
assert.equal(game.current.cells[45],"P");
game.go(2);
assert.equal(game.current.cells[45],"p");
game.go(0);
assert.equal(game.current.cells,diagram);
game.go(game.last);
assert.equal(game.current.cells[45],"P");
game.go(-1);
assert.equal(game.cursor,3);
game.go(0);
play(game,"f2","f3");
assert.equal(game.current.notation,"Wf3");
assert.equal(game.last,1);
play(game,"d10","c8");
assert.equal(game.current.notation,"Nc8");
assert.equal(referenceBoard.rows.join(""),diagram);

game = fixture({a2:"R",a5:"p",c2:"P",e5:"B",d6:"P",j8:"N"});
assert.ok(has(game,"a2","a5") && !has(game,"a2","a6") && !has(game,"a2","c2"));
assert.ok(!has(game,"a2","a1") && !has(game,"a2","j3") && !has(game,"j8","b8"));
assert.ok(has(game,"j8","h9") && !has(game,"j8","i10"));
assert.ok(has(game,"e5","h8") && !has(game,"e5","c7"));
game = fixture({e2:"w",d2:"R"});
assert.ok(!has(game,"f1","e2") && has(game,"d2","e2"));
game = fixture({f2:"w"}, "Black");
play(game,"f2","f1");
assert.match(game.current.result,/Black wins/);
assert.equal(game.legal.length,0);
assert.ok(!has(fixture({f2:"w"}, "Black",{kingCapture:false}),"f2","f1"));
game = fixture({e9:"r",a3:"R"});
assert.ok(has(game,"f1","e1"));
assert.ok(!has(fixture({e9:"r"},"White",{kingSafety:true}),"f1","e1"));
assert.ok(has(fixture({f8:"r",a3:"R"}),"a3","a4"));
assert.ok(has(fixture({f8:"r",f3:"R"}),"f3","a3"));
assert.ok(!has(fixture({f8:"r",f3:"R"},"White",{kingSafety:true}),"f3","a3"));

// Friendly zone origins, occupied origins, moving within a zone, no chaining.
game = fixture({f2:"R"});
assert.ok(has(game,"f2","e6") && has(game,"f2","e3"));
assert.equal(game.choices(at("f2"),at("e6")).length,1);
play(game,"f2","e6");
assert.equal(game.current.cells[at("f2")],".");
assert.equal(game.side,"Black");
assert.ok(!has(fixture({f2:"R",e2:"P",e3:"p"}),"f2","e6"));
assert.ok(has(fixture({f2:"R",e2:"P"}),"f2","e6"));
assert.ok(!has(fixture({f2:"R",e2:"P",e3:"P",f3:"P"}),"f2","e6"));
assert.ok(!has(fixture({f2:"r"},"Black"),"f2","e6"));
assert.ok(has(fixture({f9:"r"},"Black"),"f9","e5"));
assert.ok(!has(fixture({f2:"R"},"White",{zones:false}),"f2","e6"));
assert.ok(!has(fixture({f2:"N"},"White",{reposition:false}),"f2","e3"));
assert.ok(has(fixture({f2:"R",e3:"p"}),"f2","e3"));
assert.ok(!has(fixture({f2:"R",e3:"p"},"White",{inZoneCapture:false}),"f2","e3"));
assert.ok(has(fixture({f2:"N"}),"f2","c4"));
assert.ok(!has(fixture({f2:"N"}),"f2","d6"));
assert.ok(has(fixture({f2:"W"}),"f2","e7"));
assert.ok(has(fixture({f2:"P"}),"f2","e4"));
assert.ok(!has(fixture({f2:"P"},"White",{zonePawns:false}),"f2","e4"));
assert.ok(has(fixture({f1:".",f2:"K"}),"f2","d4"));
assert.ok(!has(fixture({f1:".",f2:"K"},"White",{zoneKings:false}),"f2","d4"));

game = fixture({e4:"P",f5:"r"});
assert.ok(has(game,"e4","e6") && has(game,"e4","f5") && !has(game,"e4","e3"));
assert.ok(!has(fixture({e4:"P",e5:"p"}),"e4","e6"));
assert.ok(!has(fixture({e4:"P",e6:"p"}),"e4","e6"));
assert.ok(!has(fixture({e4:"P"},"White",{doubleStep:false}),"e4","e6"));
assert.ok(!has(fixture({e4:"P"},"White",{}, {freshPawns:[]}),"e4","e6"));
assert.ok(!has(fixture({a2:"P"}),"a2","a4"));
for (const enabled of [false,true]) {
  game = fixture({e4:"P",d6:"p"},"White",{enPassant:enabled});
  play(game,"e4","e6");
  assert.equal(has(game,"d6","e5"),enabled);
  if (enabled) {
    play(game,"d6","e5");
    assert.equal(game.current.cells[at("e6")],".");
    assert.equal(game.current.quiet,0);
    game.go(1);
    play(game,"f10","g10");
    assert.equal(game.current.ep,null);
  }
}
for (const file of "abcdefghij") {
  for (const side of ["White","Black"]) {
    const white = side === "White";
    const edge = "abij".includes(file);
    const rank = white ? (edge ? 9 : 10) : (edge ? 2 : 1);
    const target = file + rank;
    const source = file + (rank + (white ? -1 : 1));
    game = fixture({f1:".",f10:".",d5:"K",g6:"k",[source]:white?"P":"p"},side);
    assert.deepEqual(game.choices(at(source),at(target)).map(m => m.promotion),["Q","R","B","N"]);
    for (const invalid of ["K","W",""]) assert.equal(game.record(at(source),at(target),invalid),false);
    play(game,source,target,"N");
    assert.equal(game.current.cells[at(target)],white?"N":"n");
  }
}
game = fixture({b8:"P",c9:"r",a9:"q"});
play(game,"b8","a9","R");
assert.equal(game.current.notation,"bxa9=R");

for (const rank of [1,10]) {
  const white = rank === 1;
  const side = white ? "White" : "Black";
  const rook = white ? "R" : "r";
  const king = white ? "K" : "k";
  for (const [id, k, r] of [["K1","h","g"],["K2","g","f"],["Q1","c","d"],["Q2","d","e"],["Q3","e","f"]]) {
    game = fixture({["c"+rank]:rook,["h"+rank]:rook},side);
    if (id === "K2" || id === "Q3") assert.equal(game.choices(at("f"+rank),at(k+rank)).length,2);
    play(game,"f"+rank,k+rank,id);
    assert.equal(game.current.cells[at(k+rank)],king);
    assert.equal(game.current.cells[at(r+rank)],rook);
    assert.ok(game.current.castled.includes(side));
    assert.equal(game.current.quiet,1);
    game.go(0);
    assert.ok(game.legal.some(m => m.castle === id));
  }
}
const castleCount = g => g.legal.filter(m => m.castle).length;
assert.equal(castleCount(fixture({h1:"R",g1:"N"})),0);
assert.equal(castleCount(fixture({h1:"R",g5:"r"})),2);
assert.equal(castleCount(fixture({h1:"R",g5:"r"},"White",{safeCastle:true})),0);
assert.equal(castleCount(fixture({h1:"R"},"White",{castling:false})),0);
assert.equal(castleCount(fixture({h1:"R"},"White",{unmovedCastle:false},{castled:["White"]})),0);
for (const source of ["h","f"]) {
  game = fixture({h1:"R"});
  play(game,source+"1",source+"2");
  play(game,"f10","g10");
  play(game,source+"2",source+"1");
  play(game,"g10","f10");
  assert.equal(castleCount(game),0);
  assert.notEqual(game.current.key, game.positions[0].key);
}

game = fixture({});
assert.ok(!game.current.result);
for (let i=0;i<2;i++) {
  play(game,"f1","g1"); play(game,"f10","g10");
  play(game,"g1","f1"); play(game,"g10","f10");
}
assert.match(game.current.result,/Threefold/);
game.go(4);
assert.ok(!game.current.result);
game = fixture({a5:"R"},"White",{}, {quiet:99});
play(game,"a5","a6");
assert.match(game.current.result,/Fifty/);
game = fixture({a5:"R",a6:"n"},"White",{}, {quiet:99});
play(game,"a5","a6");
assert.equal(game.current.quiet,0);
game = fixture({f1:".",a2:"K",a3:"P",b3:"P",b2:"P"},"White",{pawns:false});
assert.match(game.current.result,/Stalemate/);
game = fixture({});
assert.equal(game.agreeDraw(true,false),false);
assert.equal(game.agreeDraw(true,true),true);
assert.equal(game.legal.length,0);
game = fixture({c5:"R",g5:"R"});
play(game,"c5","e5");
assert.equal(game.current.notation,"Rce5");
game = fixture({c4:"R",c7:"R"});
play(game,"c4","c6");
assert.equal(game.current.notation,"R4c6");

// Sub-lines (variations): branching preserves main line and supports switching between branches.
game = new AnalysisLine(v01);
play(game,"e4","e5");
const main1 = game.node.id;
play(game,"f7","f6");
game.goNode(0);
play(game,"c2","c4");
const sub1 = game.node.id;
assert.equal(game.root.children.length, 2);
assert.equal(game.current.notation, "c4");
game.goNode(0);
play(game,"c2","c4"); // Re-playing an existing branch reuses its node without duplicating.
assert.equal(game.root.children.length, 2);
assert.equal(game.node.id, sub1);
game.goNode(main1);
assert.equal(game.current.notation, "e5");
game.step("next");
assert.equal(game.current.notation, "f6");
game.step("first");
assert.equal(game.cursor, 0);

// Context-menu tree operations: promote variation, make main line, PGN export, delete from here.
game = new AnalysisLine(v01);
play(game,"e4","e5");
const m1 = game.node.id;
game.goNode(0);
play(game,"c2","c4");
const v1 = game.node.id;
game.goNode(0);
play(game,"h2","h4");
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

console.log("Experimental movement, Wizard, zone, castling, promotion, history and termination checks passed");
