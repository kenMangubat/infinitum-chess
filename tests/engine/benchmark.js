// Reproducible search benchmarks and paired matches. See docs/architecture-design.md.
// Pass --baseline with a previous dist/infinitum.js on stdin. Only the WASM
// payload is read. Both engines must use the same rule profile and move format.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const args = process.argv.slice(2);
const number = (name, fallback) => {
  if (!args.includes(name)) return fallback;
  const n = Number(args[args.indexOf(name) + 1]);
  assert(Number.isInteger(n) && n > 0, "Expected a positive integer after " + name);
  return n;
};
const pairs = number("--pairs", 0);
const budget = number("--ms", 0);
const depth = number("--depth", budget ? 17 : 2);
const cap = number("--plies", 100);
assert(depth <= 17);
const files = ["dist/infinitum.js", "src/rules/board.js", "src/rules/movement.js", "src/engine/analysis.js"];
const source = files.map(f => fs.readFileSync(path.join(__dirname, "../..", f), "utf8")).join("\n");
const { AnalysisLine, core, prepareSearch, searchPosition, searchRoot, infinitumModule } =
  vm.runInNewContext(source + "\n({ AnalysisLine, core, prepareSearch, searchPosition, searchRoot, infinitumModule })", { atob });
const modules = [infinitumModule];
if (args.includes("--baseline")) {
  const payload = fs.readFileSync(0, "utf8").match(/infinitumBinary = '([A-Za-z0-9+/=]+)'/);
  assert(payload, "Pipe a previous generated engine into --baseline");
  modules.push(new WebAssembly.Module(Buffer.from(payload[1], "base64")));
}

function play(line, m) {
  assert(m && line.record(m.from, m.to, m.castle || m.promotion || "", m.captureAt), "Illegal search result");
}
function search(line, engine, limit, ms = 0) {
  const job = { ...searchPosition(line), module: engine.module };
  engine.instance = prepareSearch(job, undefined, engine.instance);
  const { api } = engine.instance;
  const roots = Array.from(line.legal, core.encode);
  const sign = line.side === "White" ? 1 : -1;
  let completed;
  const start = performance.now();
  for (let d = 1; d <= limit; ++d) {
    const estimate = api.windowSearch ? searchRoot(api, d, roots, completed) : sign * api.iteration(d, 0);
    const elapsed = performance.now() - start;
    // Synchronous WASM can overrun. Discard the late iteration, just as
    // the browser would on timeout. Track unavoidable depth-one fallbacks.
    if (ms && elapsed > ms && completed) break;
    const best = new Uint32Array(api.memory.buffer, api.variation(), 1)[0];
    assert(roots.includes(best));
    completed = { best, estimate, depth: d, nodes: api.nodes(), elapsed };
    if (ms && (elapsed >= ms || Math.abs(estimate) === 29999)) break;
  }
  return completed;
}

let seed = 239;
function opening(plies) {
  const game = new AnalysisLine();
  for (let ply = 0; ply < plies && game.legal.length; ++ply) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    play(game, game.legal[seed % game.legal.length]);
  }
  return game;
}
function benchmark() {
  const suite = [0, 6, 12, 18, 24, 30].map(opening);
  for (const module of modules) search(suite[0], { module }, 5);
  const results = modules.map(() => []);
  for (const [i, line] of suite.entries()) {
    assert(line.legal.length);
    const order = modules.map((_, j) => j);
    if (i % 2) order.reverse();
    for (const j of order) {
      const r = search(line, { module: modules[j] }, number("--depth", 6));
      results[j].push(r);
      console.log(j ? "baseline" : "current", "position", i, "depth", r.depth,
        "nodes", r.nodes, "ms", r.elapsed.toFixed(1), "move", r.best, "score", r.estimate);
    }
  }
  results.forEach((rows, i) => console.log(i ? "baseline" : "current", "total nodes",
    rows.reduce((n,r) => n + r.nodes, 0), "ms", rows.reduce((n,r) => n + r.elapsed, 0).toFixed(1)));
}
// Synthetic pawn races stress the staggered promotion edge and endgame
// play. The 1,000 diagrams have both kings, no castling, and no initial check.
function race(i) {
  const base = new AnalysisLine().current;
  const cells = base.cells.replace(/[a-z]/gi, ".").split("");
  const id = (i * 373) % 1000;
  cells[92 + (id % 6)] = "K";
  cells[2 + Math.floor(id / 6) % 6] = "k";
  cells[20 + id % 30] = "P";
  cells[50 + Math.floor(id / 30) % 30] = "p";
  const game = new AnalysisLine({ ...base, cells: cells.join(""), rookRights: [] });
  assert(game.legal.length && !game.inCheck);
  return game;
}
function matches() {
  assert(modules.length === 2, "Paired matches need --baseline");
  const stats = { wins: 0, losses: 0, draws: 0, unfinished: 0, plies: 0, lateFirst: [0, 0] };
  for (let i = 0; i < pairs; i++) {
    let game;
    if (args.includes("--races")) game = race(i);
    else do { game = opening(4 + i % 9); } while (!game.legal.length);
    const start = game.cursor;
    for (const black of [0, 1]) {
      const engines = modules.map(module => ({ module }));
      game.go(start);
      for (let n = 0; n < cap && game.legal.length; ++n) {
        const id = Number(game.side === "Black") ^ black;
        const choice = search(game, engines[id], depth, budget);
        if (budget && choice.elapsed > budget) stats.lateFirst[id]++;
        play(game, game.legal.find(m => core.encode(m) === choice.best));
        ++stats.plies;
      }
      const outcome = game.current.result;
      if (!outcome) ++stats.unfinished;
      else if (outcome.startsWith("Draw")) ++stats.draws;
      else if (outcome.startsWith(black ? "Black wins" : "White wins")) ++stats.wins;
      else ++stats.losses;
    }
    if ((i+1) % 100 === 0) console.log(i+1, "pairs", JSON.stringify(stats));
  }
  console.log("Current as both colors", { pairs, depth, budget, cap, ...stats });
}
if (pairs) matches();
else benchmark();
