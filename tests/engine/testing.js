// Run with node tests/engine/testing.js. No browser or third-party packages needed.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const { resolveObjectURL } = require("node:buffer");
const { Worker } = require("node:worker_threads");
const files = ["rules/board.js", "rules/movement.js", "engine/testing.js", "engine/analysis.js"];
const workers = [];
class TestWorker {
  constructor(url) { this.script = resolveObjectURL(url); workers.push(this); }
  postMessage(request) { this.request = request; }
  terminate() { this.stopped = true; }
  send(data) { this.onmessage({ data }); }
}

const source = fs.readFileSync(path.join(__dirname, "../../dist/infinitum.js"), "utf8") + "\n" + files.map(file => fs.readFileSync(path.join(__dirname, "../../src", file), "utf8")).join("\n");
const { AnalysisLine, TestingEngine, botProfiles, lossRange, searchBot, prepareSearch, searchPosition, initialPosition, legalMoves, AnalysisEngine, core } =
  vm.runInNewContext(source + "\n({ AnalysisLine, TestingEngine, botProfiles, lossRange, searchBot, prepareSearch, searchPosition, initialPosition, legalMoves, AnalysisEngine, core })",
    { Worker: TestWorker, Blob, URL, atob, setTimeout, clearTimeout });

const engine = new TestingEngine();
const line = new AnalysisLine();
let replies = 0;
const receive = move => {
  replies++;
  assert.ok(line.legal.includes(move));
};

engine.request(line, receive);
const first = workers[0];
assert.equal(first.request.roots.length, line.legal.length);
engine.request(line, receive);
assert.ok(first.stopped);
first.send({ code: first.request.roots[0], done: true });
assert.equal(replies, 0);
const current = workers[1];
current.send({ code: current.request.roots[0] });
assert.equal(replies, 0);
current.send({ code: current.request.roots[0], done: true });
assert.equal(replies, 1);
engine.request(line, receive);
line.record(64, 54);
workers[2].send({ code: workers[2].request.roots[0], done: true });
assert.equal(replies, 1);
engine.request(line, receive);
engine.cancel();
workers[3].send({ code: workers[3].request.roots[0], done: true });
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
const priorWorkers = workers.length;
engine.request(mated, receive);
assert.equal(workers.length, priorWorkers);

function botRequest(game, level) {
  return { ...searchPosition(game), profile: botProfiles[level], roots: game.legal.map(core.encode) };
}

// Assert sampling probabilities independently of which moves a position offers.
for (const [level, expected] of [[1, [45,25,18,12]], [2, [65,20,10,5]], [3, [80,13,5,2]]]) {
  const buckets = [0,0,0,0];
  for (let roll = 0; roll < 100; ++roll) {
    const [min] = lossRange(botProfiles[level], roll);
    ++buckets[[0,50,120,250].indexOf(min)];
  }
  assert.deepEqual(buckets, expected);
}

function puzzle(pieces, side) {
  const board = start.cells.replace(/[a-z]/gi, ".").split("");
  for (const [index, piece] of Object.entries(pieces)) board[index] = piece;
  return new AnalysisLine({ ...start, cells: board.join(""), side });
}
const poison = puzzle({95:"K", 5:"k", 62:"Q", 42:"p", 22:"r"}, "White");
assert.ok(poison.choices(62, 42).length); // Qxc6 allows ...Rxc6
const threat = puzzle({95:"K", 2:"k", 23:"W", 47:"r", 57:"P"}, "Black");
assert.ok(threat.record(47, 57) && threat.record(23, 12));
assert.match(threat.current.result, /Checkmate/);
threat.step("first");
for (const level of [1,2,3]) {
  // Even a blunder roll must not give away a queen or allow mate in one.
  const worst = () => 0.005;
  const choice = searchBot(botRequest(poison, level), () => {}, worst);
  assert.equal(choice.depth, level + 2);
  assert.notEqual(choice.code, core.encode(poison.choices(62, 42)[0]));
  const defense = searchBot(botRequest(threat, level), () => {}, worst);
  const move = threat.legal.find(m => core.encode(m) === defense.code);
  assert.ok(threat.record(move.from, move.to));
  for (const reply of threat.legal) {
    assert.ok(threat.record(reply.from, reply.to));
    assert.doesNotMatch(threat.current.result || "", /Checkmate/);
    threat.step("previous");
  }
  threat.step("first");
  for (const game of [immune, poison]) {
    const request = botRequest(game, level);
    // Hints and check evasions must never sample a weaker move.
    const selected = searchBot({ ...request, hint: game === poison }, () => {}, () => assert.fail());
    assert.ok(request.roots.includes(selected.code));
  }
}

for (let n = 0; n < 80 && line.legal.length; n++) {
  const before = line.current;
  const moves = legalMoves(before);
  const choice = searchBot(botRequest(line, 1), () => {}, () => 0.75);
  const candidate = moves.find(m => core.encode(m) === choice.code);
  assert.ok(candidate);
  assert.ok(line.record(candidate.from, candidate.to, candidate.promotion || candidate.castle || ""));
  const after = line.current;
  line.go(line.cursor - 1);
  assert.equal(line.current, before);
  line.go(line.last);
  assert.equal(line.current, after);
}
console.log("Bot selection, centralized rules, worker cancellation, checkmate, and replay checks passed");

// Run the exact Blob worker script in an isolated thread with browser-style messaging.
async function runWorker(job, limit) {
  const script = await job.script.text();
  const thread = new Worker(`
    const { parentPort } = require("node:worker_threads");
    const postMessage = data => parentPort.postMessage(data);
    let onmessage;
    ${script}
    parentPort.once("message", data => onmessage({ data }));
  `, { eval: true });
  const messages = [];
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Search did not terminate")), 20000);
      thread.on("message", data => messages.push(data));
      thread.on("error", reject);
      thread.on("exit", code => {
        clearTimeout(timer);
        if (code) reject(new Error("Worker exit " + code));
        else resolve();
      });
      thread.postMessage({ ...job.request, limit });
    });
  } finally {
    await thread.terminate();
  }
  return messages;
}

async function testBot() {
  const game = new AnalysisLine();
  for (const level of [1,2,3]) {
    let selected = null;
    engine.request(game, move => { selected = move; }, level, { budgetMs: 5000 });
    const worker = workers.at(-1);
    const results = await runWorker(worker);
    assert.equal(results[0].depth, 2);
    assert.equal(results.at(-1).depth, level + 2);
    assert.ok(results.at(-1).done);
    results.forEach(data => worker.send(data));
    assert.ok(worker.stopped && game.legal.includes(selected));
  }
  // If a deeper search runs out of time, use the completed reply search.
  const played = [];
  engine.request(game, move => played.push(move), 3, { budgetMs: 10 });
  const job = workers.at(-1);
  job.send({ code: job.request.roots[0] });
  await new Promise(resolve => setTimeout(resolve, 30));
  job.send({ code: job.request.roots[1], done: true });
  assert.ok(job.stopped);
  assert.deepEqual(played, [game.legal[0]]);
  engine.request(game, move => played.push(move), 2);
  workers.at(-1).send({ code: -999, done: true });
  assert.equal(played[1], null);
  console.log("Bot profiles, tactical defenses, worker search, hints and deadline passed");
}

async function testAnalysis() {
  const search = new AnalysisEngine();
  const opening = new AnalysisLine();
  const reports = [], progress = [];
  const report = data => reports.push(data);
  search.request(opening, report);
  const stale = workers.at(-1);
  search.request(opening, report, nodes => progress.push(nodes));
  assert.ok(stale.stopped);
  const job = workers.at(-1);
  const snapshot = JSON.stringify(opening.current);
  const messages = await runWorker(job, 7);
  for (const data of messages) {
    stale.send(data);
    job.send(data);
  }
  assert.deepEqual(reports.map(r => r.depth), [1, 2, 3, 4, 5, 6, 7]);
  assert.ok(progress.length && progress[0] > 0);
  for (const r of reports) {
    assert.ok(opening.legal.includes(r.move));
    assert.ok(r.continuation.length > 0 && r.continuation.length <= r.depth);
    assert.ok(Number.isFinite(r.score));
  }
  assert.equal(JSON.stringify(opening.current), snapshot);
  const replay = await runWorker(job, 3);
  assert.deepEqual(replay, messages.slice(0, 3));
  opening.record(64, 54);
  job.send(messages[0]);
  assert.ok(job.stopped);
  assert.equal(reports.length, 7);
  search.request(opening, report);
  search.cancel();
  workers.at(-1).send(messages[0]);
  assert.equal(reports.length, 7);
  search.request(mated, report);
  assert.equal(search.pool.length, 0);

  for (const position of [new AnalysisLine(), opening]) {
    const ranked = [];
    search.request(position, data => ranked.push(data), undefined, { threads: 3, lines: 5 });
    const group = search.pool.slice();
    assert.equal(group.length, 3);
    const roots = group.flatMap(worker => worker.request.roots);
    assert.equal(new Set(roots).size, position.legal.length);
    const results = await Promise.all(group.map(worker => runWorker(worker, 2)));
    group.forEach((worker, i) => results[i].forEach(message => worker.send(message)));
    assert.equal(ranked.length, 2);
    const rows = ranked[1].variations;
    assert.equal(new Set(rows.map(row => row.best)).size, 5);
    assert.ok(rows.every(row => position.legal.includes(row.move)));
    const direction = position.side === "White" ? 1 : -1;
    assert.ok(rows.every((row, i) => !i || direction * (rows[i - 1].score - row.score) >= 0));
    search.cancel();
    assert.ok(group.every(worker => worker.stopped));
  }
  const timed = [];
  search.request(new AnalysisLine(), r => timed.push(r), undefined, { seconds: 0.03, lines: 0 });
  const limited = search.pool[0];
  limited.send(messages[0]);
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.ok(limited.stopped && timed.at(-1).timedOut);
  assert.equal(timed.at(-1).depth, 1);
  limited.send(messages[1]);
  assert.equal(timed.length, 2);
  console.log("Multi-line ranking, parallel workers and time limit passed");

  // Wizard can force mate in one. Mirror the diagram to check score sign.
  for (const side of ["White", "Black"]) {
    const board = start.cells.replace(/[a-z]/gi, ".").split("");
    board[95] = "K"; board[2] = "k"; board[23] = "W";
    const cells = side === "White" ? board.join("") :
      board.reverse().map(p => p === "K" ? "k" : p === "k" ? "K" : p === "W" ? "w" : p).join("");
    const puzzle = new AnalysisLine({ ...start, cells, side });
    for (const level of [1,2,3]) {
      const win = searchBot(botRequest(puzzle, level), () => {}, () => assert.fail());
      assert.equal(win.score, 29999);
    }
    search.request(puzzle, report);
    const solved = await runWorker(workers.at(-1), 17);
    assert.equal(solved.length, 17);
    assert.ok(solved.every(r => r.score === (side === "White" ? 29999 : -29999)));
    const data = solved.at(-1);
    assert.match(data.continuation[0], /#$/);
    const move = puzzle.legal.find(m => core.encode(m) === data.best);
    assert.ok(move && puzzle.record(move.from, move.to));
    assert.match(puzzle.current.result, /Checkmate/);
  }

  // The losing side can use its own branch history to force a draw.
  const end = start.cells.replace(/[a-z]/gi, ".").split("");
  end[95] = "K"; end[5] = "k"; end[50] = "R";
  const repetition = new AnalysisLine({ ...start, cells: end.join("") });
  for (const [from, to] of [[95,96], [5,6], [96,95], [6,5], [95,96], [5,6], [96,95]]) {
    assert.ok(repetition.record(from, to));
  }
  search.request(repetition, report);
  const draw = (await runWorker(workers.at(-1), 3)).at(-1);
  assert.equal(draw.score, 0);
  assert.deepEqual(draw.continuation, ["Kf10"]);
  assert.ok(repetition.record(6, 5));
  assert.match(repetition.current.result, /Threefold/);

  // Every legal move reaches the quiet-move draw threshold in this fixture.
  const almostDrawn = new AnalysisLine({ ...start, cells: end.join(""), quiet: 99 });
  search.request(almostDrawn, report);
  const final = workers.at(-1);
  assert.equal(final.request.limit, 17);
  const full = await runWorker(final, final.request.limit);
  assert.equal(full.length, 17);
  for (const data of full) {
    assert.equal(data.score, 0);
    final.send(data);
  }
  assert.ok(final.stopped);
  assert.equal(reports.at(-1).depth, 17);
  assert.ok(almostDrawn.legal.includes(reports.at(-1).move));
  console.log("Analysis worker, progress, mate signs, legal PV, stale results and depth-17 stop passed");
}
// Optional, deterministic strength check. Each pairing plays both colors.
// Grade the chosen move against a separate depth-five search without sampling.
function selfPlay() {
  let seed = 777;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const totals = [null, [0,0,0,0], [0,0,0,0], [0,0,0,0]];
  for (const [white, black] of [[1,2],[2,1],[1,3],[3,1],[2,3],[3,2]]) {
    const game = new AnalysisLine();
    for (let ply = 0; ply < 40 && game.legal.length; ++ply) {
      const level = game.side === "White" ? white : black;
      const job = botRequest(game, level);
      const choice = searchBot(job, () => {}, random);
      const { api } = prepareSearch(job);
      let best;
      for (let depth = 1; depth <= 5; ++depth) best = api.iteration(depth, 0);
      const principal = new Uint32Array(api.memory.buffer, api.variation(), 1)[0];
      let loss = 0;
      if (choice.code !== principal) {
        new Uint32Array(api.memory.buffer, api.output(), 1)[0] = choice.code;
        loss = (best - api.iteration(5, 1)) * (game.side === "White" ? 1 : -1);
      }
      ++totals[level][loss >= 250 ? 3 : loss >= 120 ? 2 : loss >= 50 ? 1 : 0];
      const move = game.legal.find(m => core.encode(m) === choice.code);
      assert.ok(move && game.record(move.from, move.to, move.castle || move.promotion || ""));
    }
    console.log("Levels", white, black, "plies", game.cursor, game.current.result || "sample complete");
  }
  console.log("Depth-5 review. Good, inaccuracy, mistake, blunder counts");
  ["Casual", "Club", "Focused"].forEach((name, i) => {
    const buckets = totals[i + 1];
    console.log(name, buckets, (100 * buckets[3] / buckets.reduce((a, b) => a + b)).toFixed(1) + "% blunders");
  });
}

if (process.argv.includes("--self-play")) selfPlay();
testBot().then(testAnalysis).catch(error => { console.error(error); process.exitCode = 1; });
