// Run with node tests/engine/testing.js. No browser or third-party packages needed.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const files = ["rules/board.js", "rules/movement.js", "engine/testing.js"];
const workers = [];
class TestWorker {
  constructor() { workers.push(this); }
  postMessage(request) { this.request = request; }
  terminate() { this.stopped = true; }
  send(index) { this.onmessage({data: index}); }
}

const source = files.map(file => fs.readFileSync(path.join(__dirname, "../../src", file), "utf8")).join("\n");
const { AnalysisLine, TestingEngine, createRules, rankOptions, initialPosition, legalMoves } =
  vm.runInNewContext(source + "\n({ AnalysisLine, TestingEngine, createRules, rankOptions, initialPosition, legalMoves })",
    { Worker: TestWorker, Blob, URL });

const engine = new TestingEngine();
const line = new AnalysisLine(createRules(true, { doubleStep:false }));
let replies = 0;
const receive = move => {
  replies++;
  assert.ok(line.legal.includes(move));
};
engine.request(new AnalysisLine(), receive);
assert.equal(workers.length, 0);
engine.request(line, receive);
const first = workers[0];
assert.equal(first.request.rules, line.rules);
assert.ok(first.request.moves.every(m => m.passed === undefined));
engine.request(line, receive);
assert.ok(first.stopped);
first.send(0);
assert.equal(replies, 0);
const current = workers[1];
current.send(rankOptions(current.request));
assert.equal(replies, 1);
engine.request(line, receive);
line.record(64,54);
workers[2].send(0);
assert.equal(replies, 1);
engine.request(line, receive);
engine.cancel();
workers[3].send(0);
assert.equal(replies, 1);

// UNVERIFIED: A testing bot must use the same v0.1 restrictions as analysis.
const start = initialPosition();
const cells = start.cells.replace(/[a-z]/gi,".").split("");
cells[95] = "K";
cells[84] = "w";
cells[5] = "k";
const immune = new AnalysisLine(createRules(true), {...start, cells: cells.join("")});
assert.ok(immune.legal.every(move => move.to !== 84));
const win = new AnalysisLine(createRules(true), {...start, cells: cells.join(""), side:"Black"});
const winner = win.legal[rankOptions({rules:win.rules, moves:win.legal})];
assert.equal(winner.capture, "K");
assert.ok(win.record(winner.from,winner.to));
assert.equal(win.legal.length,0);
assert.equal(rankOptions({rules:win.rules,moves:win.legal}),-1);

for (let n = 0; n < 80 && line.legal.length; n++) {
  const before = line.current;
  const moves = legalMoves(before, line.rules);
  const candidate = moves[rankOptions({rules:line.rules, moves})];
  assert.ok(line.record(candidate.from,candidate.to,candidate.promotion || candidate.castle || ""));
  const after = line.current;
  line.go(line.cursor - 1);
  assert.equal(line.current, before);
  line.go(line.last);
  assert.equal(line.current, after);
}
console.log("Bot selection, shared rules, worker cancellation and replay checks passed");
