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
  postMessage(request) {
    this.request = request;
    if (request.position) this.initial = request;
  }
  terminate() { this.stopped = true; }
  send(data) { this.onmessage({ data }); }
}

const source = fs.readFileSync(path.join(__dirname, "../../dist/infinitum.js"), "utf8") + "\n" + files.map(file => fs.readFileSync(path.join(__dirname, "../../src", file), "utf8")).join("\n");
const { AnalysisLine, TestingEngine, botProfiles, lossRange, searchBot, prepareSearch, searchPosition, searchRoot, initialPosition, legalMoves, AnalysisEngine, GameReviewer, classifyReviewMove, computeReviewAccuracy, core } =
  vm.runInNewContext(source + "\n({ AnalysisLine, TestingEngine, botProfiles, lossRange, searchBot, prepareSearch, searchPosition, searchRoot, initialPosition, legalMoves, AnalysisEngine, GameReviewer, classifyReviewMove, computeReviewAccuracy, core })",
    { Worker: TestWorker, Blob, URL, atob, setTimeout, clearTimeout, performance });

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

// Engine consumes the centralized rules: Wizard King-immunity and King-Capture termination.
const start = initialPosition();
const cells = start.cells.replace(/[a-z]/gi, ".").split("");
cells[95] = "K";
cells[86] = "w"; // g2 attacks f1 but leaves an escape.
cells[5] = "k";
const immune = new AnalysisLine({ ...start, cells: cells.join("") });
assert.equal(immune.inCheck, true);
assert.ok(immune.legal.length && immune.legal.every(move => move.to !== 86));

// Checkmate termination: no safe move and no King capture -> immediate Checkmate.
const mateCells = start.cells.replace(/[a-z]/gi, ".").split("");
mateCells[95] = "K";
mateCells[2] = "k";
mateCells[12] = "W";
const mated = new AnalysisLine({ ...start, cells: mateCells.join(""), side: "Black" });
assert.equal(mated.inCheck, true);
assert.match(mated.current.result, /White wins · Checkmate/);
assert.equal(mated.legal.length, 0);
const priorWorkers = workers.length;
engine.request(mated, receive);
assert.equal(workers.length, priorWorkers);

// King-Capture termination: once the King is physically captured, no legal moves remain and no worker spawns.
const capCells = start.cells.replace(/[a-z]/gi, ".").split("");
capCells[95] = "K";
capCells[2] = "k";
capCells[12] = "W";
const capturedGame = new AnalysisLine({ ...start, cells: capCells.join(""), side: "White" });
assert.ok(capturedGame.record(12, 2));
assert.match(capturedGame.current.result, /White wins · King captured/);
assert.equal(capturedGame.legal.length, 0);
engine.request(capturedGame, receive);
assert.equal(workers.length, priorWorkers);

// Pinned piece capturing the opponent's King immediately wins (29999) for both bot and engine.
const pinnedWin = (() => {
  const b = start.cells.replace(/[a-z]/gi, ".").split("");
  b[95] = "K"; b[25] = "r"; b[55] = "Q"; b[52] = "k"; // White Qf5 is pinned to Kf1 by Rf8, and can capture kc5
  return new AnalysisLine({ ...start, cells: b.join(""), side: "White" });
})();
const pinChoice = searchBot(botRequest(pinnedWin, 1), () => {}, () => 0.005);
assert.equal(pinChoice.score, 29999);
const pinMove = pinnedWin.legal.find(m => core.encode(m) === pinChoice.code);
assert.equal(pinMove.from, 55);
assert.equal(pinMove.to, 52);
assert.ok(pinnedWin.record(pinMove.from, pinMove.to));
assert.match(pinnedWin.current.result, /White wins · King captured/);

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
  assert.ok(threat.record(move.from, move.to, "", move.captureAt));
  for (const reply of threat.legal) {
    assert.ok(threat.record(reply.from, reply.to, "", reply.captureAt));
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
  assert.ok(line.record(candidate.from, candidate.to, candidate.promotion || candidate.castle || "", candidate.captureAt));
  const after = line.current;
  line.go(line.cursor - 1);
  assert.equal(line.current, before);
  line.go(line.last);
  assert.equal(line.current, after);
}
console.log("Bot selection, centralized rules, worker cancellation, checkmate, and replay checks passed");

// Synthetic test positions for the current training profile. Determine the
// answer from every legal reply, without treating an engine score as proof.
function orient(pieces, black) {
  if (!black) return puzzle(pieces, "White");
  const mirrored = Object.fromEntries(Object.entries(pieces).map(([sq, piece]) =>
    [99 - sq, String.fromCharCode(piece.charCodeAt(0) ^ 32)]));
  return puzzle(mirrored, "Black");
}
function testTactics() {
  const cases = [
    // Reaching the opponent's cluster cannot grant a second mating attack.
    [{10:"k", 32:"R", 74:"W", 95:"K"}, "far cluster Wizard"],
    [{10:"k", 71:"R", 74:"R", 95:"K"}, "far cluster rook"],
    [{50:"k", 12:"R", 74:"W", 95:"K"}, "projected Wizard"],
    [{20:"k", 71:"R", 74:"R", 95:"K"}, "projected rook"],
    [{80:"k", 71:"R", 74:"N", 95:"K"}, "projected knight"],
    [{19:"k", 17:"P", 28:"R", 95:"K"}, "knight promotion"],
    [{19:"k", 20:"P", 23:"R", 95:"K"}, "a-file promotion"]
  ];
  for (const [pieces, label] of cases) {
    for (const black of [false, true]) {
      const game = orient(pieces, black);
      const answers = [];
      for (const move of game.legal) {
        assert(game.record(move.from, move.to, move.promotion || move.castle || "", move.captureAt));
        if (game.current.result?.includes("Checkmate")) answers.push(move);
        game.step("previous");
      }
      assert(answers.length > 0, label);
      if (label.startsWith("far cluster")) {
        assert(answers.some(m => m.virtual));
        assert(!answers.some(m => m.to === (black ? 75 : 24)));
      }
      if (label.startsWith("projected")) assert(answers.every(m => m.virtual));
      if (label === "knight promotion") assert(answers.every(m => m.promotion === "N"));
      const { api } = prepareSearch(searchPosition(game));
      for (let d = 1; d <= 3; ++d) {
        assert.equal(api.iteration(d, 0), black ? -29999 : 29999, label);
        const best = new Uint32Array(api.memory.buffer, api.variation(), 1)[0];
        assert(answers.some(m => core.encode(m) === best), label);
      }
    }
  }
  // Only the friendly cluster enables these single-minor mating nets.
  for (const pieces of [{92:"k", 71:"K", 93:"B"}, {92:"k", 80:"K", 96:"N"}]) {
    for (const black of [false,true]) {
      const game = orient(pieces, black);
      assert(!game.current.result);
      const { api } = prepareSearch(searchPosition(game));
      assert.equal(api.iteration(1, 0), black ? -29999 : 29999);
    }
  }
  // Quiet setups that late-move reductions used to miss. Prove the solution
  // by trying every safe defense and every mating reply through the board API.
  const mates = pos => core.moves(pos).some(m => {
    const next = core.apply(pos, m);
    return core.api.inCheck(Number(next.side === "Black")) && core.api.legal() === 0;
  });
  for (const [king, wizard] of [[2,74], [10,48], [19,33], [20,48], [49,32], [70,48], [39,42], [50,39], [50,48]]) {
    for (const black of [false, true]) {
      const game = orient({95:"K", [king]:"k", [wizard]:"W"}, black);
      assert(!mates(game.current));
      const solutions = game.legal.filter(m => {
        const after = core.apply(game.current, m);
        const replies = core.moves(after);
        return replies.length && replies.every(r => {
          const next = core.apply(after, r);
          return core.moves(next).some(c => c.capture && c.capture.toUpperCase() === "K") || mates(next);
        });
      });
      assert.equal(solutions.length, 1);
      const { api } = prepareSearch(searchPosition(game));
      api.iteration(1, 0);
      api.iteration(2, 0);
      assert.equal(api.iteration(3, 0), black ? -29997 : 29997);
      const best = new Uint32Array(api.memory.buffer, api.variation(), 1)[0];
      assert(solutions.some(m => core.encode(m) === best));
    }
  }
  console.log("36 projection, promotion, minor-piece and Wizard mate positions passed");
}
testTactics();

// Static features and evaluation signs should mirror across the whole board.
for (const pieces of [
  {95:"K", 5:"k", 74:"N", 63:"P", 64:"P", 53:"b", 37:"p"},
  {95:"K", 5:"k", 72:"P", 52:"P", 36:"p"},
  {92:"K", 4:"k", 51:"Q"}
]) {
  const scores = [false, true].map(black => {
    const game = orient(pieces, black);
    const { api } = prepareSearch(searchPosition(game));
    return api.iteration(2, 0);
  });
  assert.equal(scores[0] + scores[1], 0);
}
// A bad aspiration hint must widen in both directions. A worker may only
// discard a batch whose score cannot reach the coordinator's threshold.
for (const estimate of [-900, 900]) {
  const game = new AnalysisLine();
  const { api } = prepareSearch(searchPosition(game));
  const roots = game.legal.map(core.encode);
  const probe = {
    memory: api.memory, output: api.output,
    windowSearch(d, count, alpha, beta) {
      assert.equal(count, roots.length);
      return Math.min(beta, Math.max(alpha, 27));
    }
  };
  assert.equal(searchRoot(probe, 4, roots, { estimate }), 27);
  assert.equal(searchRoot(probe, 4, roots, { estimate }, 27), null);
}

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
      // Exercise the worker through a contiguous depth range in isolation.
      thread.postMessage(job.initial ? { ...job.initial, end: limit } : job.request);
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

// Run the actual coordinator against persistent worker contexts. Complete
// batches out of order and verify the entire frontier at every depth.
async function testScheduling() {
  const analysis = new AnalysisEngine(), opening = new AnalysisLine();
  const reports = [];
  const receive = result => { assert(result); reports.push(result); };
  analysis.request(opening, receive, undefined, { threads: 3, lines: 3 });
  const pool = analysis.pool.slice();
  for (const worker of pool) {
    worker.context = vm.runInNewContext((await worker.script.text()) + "\nonmessage",
      { postMessage: message => worker.send(message) });
  }
  const roots = new Map();
  let seeded = false;
  for (let i = 0; i < 100 && reports.length < 4; ++i) {
    const worker = pool.find(w => w.busy);
    assert(worker, "Queue stalled");
    const job = worker.request;
    if (job.floor > -32000) seeded = true;
    for (let d = job.start; d <= job.end; d++) {
      const seen = roots.get(d) || new Set();
      job.roots.forEach(m => { assert(!seen.has(m)); seen.add(m); });
      roots.set(d, seen);
    }
    worker.context({ data: job });
  }
  assert(seeded);
  assert.deepEqual(reports.map(r => r.depth), [1, 2, 3, 4]);
  for (const r of reports) {
    assert.equal(roots.get(r.depth).size, opening.legal.length);
    assert.equal(new Set(r.variations.map(v => v.best)).size, 3);
    assert(r.variations.every((v, i, all) => opening.legal.includes(v.move) &&
      (!i || v.score <= all[i-1].score)));
  }
  const top = reports.at(-1);
  assert(opening.record(top.move.from, top.move.to, top.move.castle || ""));
  analysis.request(opening, receive);
  const retained = analysis.pool[0];
  assert(pool.includes(retained));
  pool.forEach(w => w.send(reports[0]));
  assert.equal(reports.length, 4);
  retained.context({ data: retained.request }); // Drain the previous position.
  assert.equal(reports.length, 4);
  assert.equal(retained.request.hints[0].best, top.reply);
  retained.context({ data: retained.request });
  assert.deepEqual(reports.slice(4).map(r => r.depth), [1, 2, 3]);
  assert(reports.slice(4).every(r => opening.legal.includes(r.move)));
  opening.step("first");
  analysis.request(opening, receive);
  await new Promise(resolve => setTimeout(resolve, 50));
  assert(retained.stopped && analysis.pool[0] !== retained);
  assert.equal(analysis.pool[0].request.hints[0].best, top.best);
  analysis.cancel();
  console.log("Dynamic batches, shared score thresholds, legal hints and stale results passed");
}

async function testAnalysis() {
  const search = new AnalysisEngine();
  // Force the worker to compare Ne3 with Nxg3 in the reported position,
  // then verify the two genuine off-destination captures via en passant.
  const knight = new AnalysisLine();
  for (const move of [[64,54], [3,24], [96,84], [24,36], [95,96,"K2"], [36,55], [83,61]]) {
    assert(knight.record(...move));
  }
  const jumped = puzzle({95:"K", 5:"k", 82:"P", 53:"p", 63:"p"}, "White");
  assert(jumped.record(82, 52));
  for (const game of [knight, jumped]) {
    const legal = game.legal.filter(m => game === knight ? m.from === 55 && [74,76].includes(m.to) : m.enPassant);
    const expected = Array.from(legal, core.encode);
    assert.equal(new Set(expected).size, 2);
    const replies = [];
    search.request(game, data => replies.push(data), undefined, { lines: 2 });
    const worker = search.pool[0];
    worker.initial.roots = expected;
    for (const message of await runWorker(worker, 2)) worker.send(message);
    assert.equal(replies.length, 2);
    for (const { variations } of replies) {
      assert.deepEqual(new Set(variations.map(v => v.best)), new Set(expected));
      assert.equal(new Set(variations.map(v => v.continuation[0])).size, 2);
      for (const v of variations) {
        assert(legal.includes(v.move));
        const { from, to, captureAt } = v.move;
        assert(game.record(from, to, "", captureAt));
        if (game === knight) {
          assert.equal(captureAt, undefined);
          assert.equal(game.current.cells[84], "N");
          assert.equal(game.current.cells[85], "W");
          assert.equal(game.current.notation, to === 74 ? "Ne3" : "Nxg3");
        } else {
          assert.equal(game.current.cells[captureAt], ".");
        }
        assert.equal(game.current.notation, v.continuation[0]);
        assert.equal(game.current.moveCode, v.best);
        game.step("previous");
      }
    }
    search.cancel();
  }
  console.log("Worker replay of Ne3, Nxg3 and en passant passed");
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
  search.request(capturedGame, report);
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

  // Wizard delivers immediate Checkmate (29999) when no safe move or King capture exists.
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
    const move = puzzle.legal.find(m => core.encode(m) === data.best);
    assert.ok(move && puzzle.record(move.from, move.to));
    assert.match(puzzle.current.result, /wins · Checkmate/);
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
      assert.ok(move && game.record(move.from, move.to, move.castle || move.promotion || "", move.captureAt));
    }
    console.log("Levels", white, black, "plies", game.cursor, game.current.result || "sample complete");
  }
  console.log("Depth-5 review. Good, inaccuracy, mistake, blunder counts");
  ["Casual", "Club", "Focused"].forEach((name, i) => {
    const buckets = totals[i + 1];
    console.log(name, buckets, (100 * buckets[3] / buckets.reduce((a, b) => a + b)).toFixed(1) + "% blunders");
  });
}

async function testGameReview() {
  // Verify same-root, same-depth GameReviewer accuracy:
  // 1) Hanging a Queen is flagged as a blunder with a better move suggested.
  // 2) Resigning after the opponent's recapture does NOT distort that move's score with ±30000.
  // 3) Forced single-legal-move replies do not inflate Best counts.
  const reviewGame = puzzle({ 95: "K", 5: "k", 62: "Q", 42: "p", 22: "r" }, "White");
  assert.ok(reviewGame.record(62, 42)); // 1. Qxc6?? (hangs Queen to ...Rxc6)
  const blunderNodeId = reviewGame.node.id;
  assert.ok(reviewGame.record(22, 42)); // 1... Rxc6 (best recapture)
  const recaptureNodeId = reviewGame.node.id;
  assert.ok(reviewGame.resign("White", { allowResignation: true }));
  assert.match(reviewGame.current.result, /Resignation/);

  const reviewer = new GameReviewer();
  const progressEvents = [];
  let reviewResult = null;
  reviewer.run(reviewGame, (done, total) => progressEvents.push([done, total]), res => { reviewResult = res; }, { minDepth: 4, maxDepth: 4, budgetMs: 500 });
  const worker = workers.at(-1);
  const messages = await runWorker(worker);
  for (const msg of messages) worker.send(msg);

  assert.ok(reviewResult, "GameReviewer did not complete");
  assert.deepEqual(progressEvents, [[1, 2], [2, 2]]);
  const blunderInfo = reviewResult.byNode.get(blunderNodeId);
  const recaptureInfo = reviewResult.byNode.get(recaptureNodeId);
  assert.equal(blunderInfo.tag, "blunder", "Hanging a Queen must be classified as blunder");
  assert.ok(blunderInfo.cpLoss >= 260 && blunderInfo.bestNotation.length > 0);
  assert.equal(recaptureInfo.tag, "best", "Resignation must not distort the prior recapture");
  assert.equal(recaptureInfo.cpLoss, 0);
  assert.ok(reviewResult.summary.White.accuracy < 45, "Blundering a Queen must sharply drop accuracy");
  assert.equal(reviewResult.summary.Black.accuracy, 100);
  assert.equal(reviewResult.summary.White.blunder, 1);
  assert.equal(reviewResult.summary.Black.best, 1);

  // Single-legal-move forced position (boxed King with only 1 escape) is tagged "forced" and does not inflate Best counts.
  const forcedGame = puzzle({ 95: "K", 80: "k", 70: "p", 81: "p" }, "Black"); // Black ka2 surrounded by pa3, pb2; only b3 (71) is legal
  assert.equal(forcedGame.legal.length, 1);
  const only = forcedGame.legal[0];
  assert.ok(forcedGame.record(only.from, only.to));
  const forcedId = forcedGame.node.id;
  let forcedResult = null;
  reviewer.run(forcedGame, () => {}, res => { forcedResult = res; }, { minDepth: 4, maxDepth: 4, budgetMs: 500 });
  const forcedWorker = workers.at(-1);
  for (const msg of await runWorker(forcedWorker)) forcedWorker.send(msg);
  assert.equal(forcedResult.byNode.get(forcedId).tag, "forced");
  assert.equal(forcedResult.summary.Black.best, 0);
  assert.equal(forcedResult.summary.Black.forced, 1);

  // Blended accuracy penalizes blunders honestly instead of hiding them in a flat average.
  const nineBest = Array.from({ length: 9 }, () => ({ accuracy: 100, winLoss: 0, bestMoverScore: 20, onlyMove: false }));
  const oneBlunder = { accuracy: 20, winLoss: 35, bestMoverScore: 20, onlyMove: false };
  const acc = computeReviewAccuracy([...nineBest, oneBlunder]);
  assert.ok(acc < 80, "Blended accuracy must reflect a major blunder instead of averaging 92%");

  // Mate throwaway and mate allowance are always blunders.
  assert.equal(classifyReviewMove(29997, 80, 2, 1, "Wf9#", {}).tag, "blunder");
  assert.equal(classifyReviewMove(20, -29998, 2, 1, "Kf2", {}).tag, "blunder");
  // Brilliant (sacrifice + top move + clear gap), Great (only winning move), Miss (failed to punish big win while staying equal).
  assert.equal(classifyReviewMove(180, 180, 1, 1, "", { secondScore: 40, sacrifice: true }).tag, "brilliant");
  assert.equal(classifyReviewMove(220, 220, 1, 1, "", { secondScore: -40, sacrifice: false, obviousCapture: false }).tag, "great");
  assert.equal(classifyReviewMove(220, 220, 1, 1, "", { secondScore: -40, sacrifice: false, obviousCapture: true }).tag, "best");
  assert.equal(classifyReviewMove(340, 20, 2, 1, "Wxf7+", {}).tag, "miss");
  assert.equal(classifyReviewMove(30, 15, 2, 1, "Nf3", {}).tag, "excellent");
  assert.equal(classifyReviewMove(30, -10, 2, 1, "Nf3", {}).tag, "good");
  console.log("GameReviewer same-depth accuracy, resignation immunity, forced moves, Brilliant/Great/Miss, and mate classification passed");
}

if (process.argv.includes("--self-play")) selfPlay();
testBot().then(testAnalysis).then(testScheduling).then(testGameReview).catch(error => { console.error(error); process.exitCode = 1; });
