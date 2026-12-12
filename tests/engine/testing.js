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
  send(index) { this.onmessage({ data: index }); }
}

const source = files.map(file => fs.readFileSync(path.join(__dirname, "../../src", file), "utf8")).join("\n");
const { AnalysisLine, TestingEngine, rankOptions, initialPosition, legalMoves } =
  vm.runInNewContext(source + "\n({ AnalysisLine, TestingEngine, rankOptions, initialPosition, legalMoves })",
    { Worker: TestWorker, Blob, URL });

const engine = new TestingEngine();
const line = new AnalysisLine();
let replies = 0;
const receive = move => {
  replies++;
  assert.ok(line.legal.includes(move));
};

engine.request(line, receive);
const first = workers[0];
assert.equal(first.request.moves.length, line.legal.length);
engine.request(line, receive);
assert.ok(first.stopped);
first.send(0);
assert.equal(replies, 0);
const current = workers[1];
current.send(rankOptions(current.request));
assert.equal(replies, 1);
engine.request(line, receive);
line.record(64, 54);
workers[2].send(0);
assert.equal(replies, 1);
engine.request(line, receive);
engine.cancel();
workers[3].send(0);
assert.equal(replies, 1);

// Engine consumes the centralized rules: Wizard King-immunity and Checkmate termination.
const start = initialPosition();
const cells = start.cells.replace(/[a-z]/gi, ".").split("");
cells[95] = "K";
cells[84] = "w";
cells[5] = "k";
const immune = new AnalysisLine({ ...start, cells: cells.join("") });
assert.equal(immune.inCheck, true);
assert.ok(immune.legal.every(move => move.to !== 84));

const mateCells = start.cells.replace(/[a-z]/gi, ".").split("");
mateCells[95] = "K";
mateCells[2] = "k";
mateCells[12] = "W";
const mated = new AnalysisLine({ ...start, cells: mateCells.join(""), side: "Black" });
assert.equal(mated.inCheck, true);
assert.match(mated.current.result, /Checkmate/);
assert.equal(mated.legal.length, 0);
assert.equal(rankOptions({ moves: mated.legal }), -1);

for (let n = 0; n < 80 && line.legal.length; n++) {
  const before = line.current;
  const moves = legalMoves(before);
  const candidate = moves[rankOptions({ moves })];
  assert.ok(line.record(candidate.from, candidate.to, candidate.promotion || candidate.castle || ""));
  const after = line.current;
  line.go(line.cursor - 1);
  assert.equal(line.current, before);
  line.go(line.last);
  assert.equal(line.current, after);
}
console.log("Bot selection, centralized rules, worker cancellation, checkmate, and replay checks passed");
