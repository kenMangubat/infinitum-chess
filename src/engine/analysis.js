// Both workers need the same board profile and reversible branch history.
function searchPosition(line) {
  const ancestors = [];
  for (let n = line.node.parent; n && ancestors.length < line.current.quiet; n = n.parent) {
    ancestors.push(n.pos);
  }
  return {
    module: infinitumModule, board: diagram, zones: zoneSquares,
    position: line.current, ancestors: ancestors.reverse()
  };
}

function prepareSearch({ module, board, zones, ancestors, position }, progress, previous) {
  const workerCore = previous || createCore(module, board, zones, progress);
  workerCore.api.beginSearch();
  for (const prior of ancestors) {
    workerCore.load(prior);
    workerCore.api.remember();
  }
  workerCore.load(position);
  return workerCore;
}

// Windows are relative to the mover. Only exact scores are exposed to the UI.
// A batch may safely stop once it cannot reach the current Kth score.
function searchRoot(api, depth, roots, hint, floor = -32000) {
  const options = new Uint32Array(api.memory.buffer, api.output(), roots.length);
  options.set(roots);
  let margin = hint && depth >= 4 ? 35 : 64000;
  const center = hint?.estimate ?? 0;
  for (;;) {
    const alpha = Math.max(floor, center - margin);
    const beta = Math.min(32000, Math.max(alpha + 1, center + margin));
    const score = api.windowSearch(depth, roots.length, alpha, beta, hint?.best || 0);
    if (Math.abs(score) >= 32000) throw new Error("Invalid search score");
    if (score <= floor) return null;
    if (score > alpha && score < beta) return score;
    margin = Math.min(64000, margin * 4);
  }
}

// Each worker keeps a private WASM instance and table. The first job for
// a position supplies its reversible history. Later jobs need only root moves.
function analyzePosition(job, state) {
  if (job.position) {
    state.core = prepareSearch(job, nodes => postMessage({ progress: nodes }), state.core);
    state.position = job.position;
  }
  const { position } = state;
  const { api, load, moves, apply, encode } = state.core;
  const sign = position.side === "White" ? 1 : -1;
  let hints = job.hints;
  for (let depth = job.start; depth <= job.end; ++depth) {
    const remaining = job.roots.slice();
    const variations = [];
    while (remaining.length && variations.length < job.lines) {
      load(position);
      const hint = hints.find(h => remaining.includes(h.best));
      const score = searchRoot(api, depth, remaining, hint, job.floor);
      if (score === null) break;
      const codes = new Uint32Array(api.memory.buffer, api.variation(), depth);
      const best = codes[0];
      if (!remaining.includes(best)) throw new Error("Invalid root move");
      const continuation = [];
      let pos = position;
      for (const code of codes) {
        if (!code) break;
        const legal = moves(pos);
        const move = legal.find(candidate => encode(candidate) === code);
        if (!move) throw new Error("Invalid continuation");
        const notation = moveNotation(move, legal);
        pos = apply(pos, move);
        const check = api.inCheck(Number(pos.side === "Black"));
        continuation.push(notation + (check ? (api.legal() ? "+" : "#") : ""));
      }
      variations.push({ score: score ? sign * score : 0, best, reply: codes[1], continuation });
      remaining.splice(remaining.indexOf(best), 1);
    }
    hints = variations.map(v => ({ best: v.best, estimate: sign * v.score }));
    postMessage({ depth, ...variations[0], variations, nodes: api.nodes() });
  }
}

class AnalysisEngine {
  static maxDepth = 17;
  pool = [];
  // Nodes belong to a specific variation. Never reuse scores as bounds across
  // histories, even if the pieces happen to be on the same squares.
  hints = new WeakMap();

  cancel() {
    clearTimeout(this.timer);
    for (const worker of this.pool) {
      clearTimeout(worker.retire);
      worker.terminate();
    }
    this.pool = [];
  }

  request(line, report, progress = () => {}, { seconds = 0, threads = 1, lines = 1 } = {}) {
    const position = line.current;
    if (position.result || !validPosition(position) || !line.legal.length) return this.cancel();
    const legal = new Map(line.legal.map(move => [core.encode(move), move]));
    const count = Math.min(threads, legal.size);
    const wanted = Math.min(legal.size, Math.max(1, lines));
    const sign = position.side === "White" ? 1 : -1;
    const same = this.hints.get(line.node);
    // The same two squares can encode different promotions or a choice of King move and castle.
    const parent = this.hints.get(line.node.parent)?.find(h => h.best === position.moveCode);
    let hints = same || (parent && legal.has(parent.reply) ?
      [{ best: parent.reply, estimate: -parent.estimate }] : []);
    const roots = [...legal.keys()];
    const request = searchPosition(line);
    const reusable = this.pool.filter(w => w.completed && !w.retire)
      .sort((a, b) => Number(a.busy) - Number(b.busy)).slice(0, count);
    this.pool = this.pool.filter(worker => !reusable.includes(worker));
    this.cancel();
    const pool = this.pool;
    const nodes = Array(count).fill(0);
    const total = () => nodes.reduce((sum, n) => sum + n, 0);
    const rank = (a, b) => sign * (b.score - a.score) || a.best - b.best;
    const pending = new Map();
    let latest = null, queue = [], outstanding = 0;
    const fail = () => {
      if (pool !== this.pool) return;
      this.cancel();
      report(null);
    };

    // Shallow iterations share one message per worker. Deeper iterations
    // use a common queue so a fast worker can pick up additional batches.
    function dispatch(worker, job, initial = false) {
      worker.busy = true;
      worker.job = job;
      const top = pending.get(job.start)?.rows;
      const floor = top?.length >= wanted ? sign * top[wanted - 1].score - 1 : -32000;
      worker.postMessage({ ...(initial ? request : {}), ...job, hints, floor, lines: wanted,
        limit: AnalysisEngine.maxDepth });
    }
    function schedule(depth) {
      const leaders = hints.map(h => h.best);
      const others = roots.filter(m => !leaders.includes(m));
      if (count === 1 && wanted === 1) {
        queue = [roots];
      } else {
        // Seed the threshold with last iteration's leaders. No move is
        // discarded on the strength of its previous-depth score alone.
        queue = leaders.map(m => [m]);
        const size = Math.max(1, Math.ceil(others.length / (count * 3)));
        for (let i = 0; i < others.length; i += size) queue.push(others.slice(i, i + size));
      }
      outstanding = queue.length;
      for (const worker of pool) {
        if (!queue.length) break;
        dispatch(worker, { start: depth, end: depth, roots: queue.shift() });
      }
    }
    const receive = (index, data) => {
      if (pool !== this.pool) return;
      if (line.current !== position || position.result) return this.cancel();
      const worker = pool[index];
      if (!data) return fail();
      nodes[index] = data.progress ?? data.nodes;
      if (data.progress) return progress(total());
      const { depth, variations } = data;
      const job = worker.job;
      if (!worker.busy || depth !== job.start || !Array.isArray(variations) ||
          variations.some(v => !job.roots.includes(v.best) || !Number.isFinite(v.score))) return fail();
      ++job.start;
      worker.busy = depth < job.end;
      worker.completed = true;
      const batch = pending.get(depth) || { rows: [], left: depth <= 3 ? count : outstanding };
      batch.rows.push(...variations);
      batch.rows.sort(rank);
      pending.set(depth, batch);
      if (--batch.left) {
        if (queue.length) dispatch(worker, { start: depth, end: depth, roots: queue.shift() });
        return;
      }
      pending.delete(depth);
      const rows = batch.rows.slice(0, wanted).map(v => ({ ...v, move: legal.get(v.best) }));
      if (rows.length !== wanted || new Set(rows.map(r => r.best)).size !== wanted) return fail();
      hints = rows.map(v => ({ best: v.best, estimate: sign * v.score, reply: v.reply }));
      this.hints.set(line.node, hints);
      latest = { ...rows[0], depth, variations: rows, nodes: total() };
      if (depth === AnalysisEngine.maxDepth) this.cancel();
      report(latest);
      if (pool === this.pool && depth >= 3) schedule(depth + 1);
    };

    const source = [squareName, moveNotation, createCore, prepareSearch, searchRoot, analyzePosition]
      .map(fn => fn.toString()).join("\n") +
      "\nconst state = {}; onmessage = e => analyzePosition(e.data, state);";
    function spawn() {
      const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
      try { return new Worker(url); }
      finally { URL.revokeObjectURL(url); }
    }
    function start(worker, i) {
      worker.onmessage = event => receive(i, event.data);
      worker.onerror = worker.onmessageerror = fail;
      dispatch(worker, { start: 1, end: 3, roots: roots.filter((_, j) => j % count === i) }, true);
    }
    try {
      pool.push(...reusable);
      while (pool.length < count) pool.push(spawn());
      pool.forEach((worker, i) => {
        if (!worker.busy) return start(worker, i);
        // A synchronous WASM search can't accept another message mid-batch.
        // Drain only its final packet, or replace it after a short grace
        // period. No scores from the old position reach the new coordinator.
        worker.onmessage = ({ data }) => {
          if (pool !== this.pool || pool[i] !== worker || data.depth !== worker.job.end) return;
          clearTimeout(worker.retire);
          worker.retire = null;
          start(worker, i);
        };
        worker.retire = setTimeout(() => {
          if (pool !== this.pool) return;
          worker.terminate();
          try {
            pool[i] = spawn();
            start(pool[i], i);
          } catch { fail(); }
        }, 24);
      });
      if (seconds > 0) this.timer = setTimeout(() => {
        if (pool !== this.pool) return;
        this.cancel();
        if (line.current === position && !position.result)
          report({ ...latest, timedOut: true, nodes: total() });
      }, seconds * 1000);
    } catch {
      fail();
    }
  }
}
