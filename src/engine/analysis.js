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

function prepareSearch({ module, board, zones, ancestors, position }, progress) {
  const workerCore = createCore(module, board, zones, progress);
  workerCore.api.beginSearch();
  for (const prior of ancestors) {
    workerCore.load(prior);
    workerCore.api.remember();
  }
  workerCore.load(position);
  return workerCore;
}

// Runs in a dedicated worker. Each instance owns its search memory and history.
function analyzePosition(request) {
  const { position, limit, roots, lines } = request;
  const { api, load, moves, apply, encode } = prepareSearch(request,
    nodes => postMessage({ progress: nodes }));
  function findLine(depth, remaining) {
    load(position);
    // The shared move buffer is also used by replay, so refill it each pass.
    new Uint32Array(api.memory.buffer, api.output(), remaining.length).set(remaining);
    const score = api.iteration(depth, remaining.length);
    const codes = new Uint32Array(api.memory.buffer, api.variation(), depth);
    const best = codes[0];
    const continuation = [];
    let pos = position;
    // Replay against the same legal generator before exposing any suggestion.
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
    if (!remaining.includes(best)) throw new Error("Invalid root move");
    return { score, best, continuation };
  }
  for (let depth = 1; depth <= limit; ++depth) {
    const remaining = roots.slice();
    const variations = [];
    while (remaining.length && variations.length < lines) {
      const pv = findLine(depth, remaining);
      variations.push(pv);
      remaining.splice(remaining.indexOf(pv.best), 1);
    }
    postMessage({ depth, ...variations[0], variations, nodes: api.nodes() });
  }
}

class AnalysisEngine {
  static maxDepth = 17;

  pool = [];

  cancel() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const worker of this.pool) worker.terminate();
    this.pool = [];
  }

  request(line, report, progress = () => {}, { seconds = 0, threads = 1, lines = 1 } = {}) {
    this.cancel();
    const position = line.current;
    if (position.result || !validPosition(position) || !line.legal.length) return;
    const legal = new Map(line.legal.map(move => [core.encode(move), move]));
    const count = Math.min(threads, legal.size);
    const wanted = Math.max(1, lines);
    const groups = Array.from({ length: count }, () => []);
    Array.from(legal.keys()).forEach((code, i) => groups[i % count].push(code));
    const pool = this.pool;
    const nodes = Array(count).fill(0);
    const total = () => nodes.reduce((sum, n) => sum + n, 0);
    const pending = new Map();
    const direction = position.side === "White" ? -1 : 1;
    let latest = null;

    const receive = (index, data) => {
      if (pool !== this.pool) return;
      if (line.current !== position || position.result) return this.cancel();
      if (!data) {
        this.cancel();
        report(null);
        return;
      }
      nodes[index] = data.progress || data.nodes;
      if (data.progress) return progress(total());

      // Compare only results at the same completed depth, even if a
      // worker on a smaller branch is several iterations ahead.
      const batch = pending.get(data.depth) || [];
      batch.push(...data.variations);
      pending.set(data.depth, batch);
      const expected = groups.reduce((n, group) => n + Math.min(group.length, wanted), 0);
      if (batch.length !== expected) return;
      pending.delete(data.depth);
      const variations = batch.sort((a, b) => direction * (a.score - b.score) || a.best - b.best)
        .slice(0, wanted).map(pv => ({ ...pv, move: legal.get(pv.best) }));
      if (variations.some(pv => !pv.move)) return receive(index, null);
      latest = { ...variations[0], depth: data.depth, variations, nodes: total() };
      if (data.depth === AnalysisEngine.maxDepth) this.cancel();
      report(latest);
    };

    const source = [squareName, moveNotation, createCore, prepareSearch, analyzePosition]
      .map(fn => fn.toString()).join("\n") + "\nonmessage = e => analyzePosition(e.data);";
    const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    try {
      const request = {
        ...searchPosition(line), lines: wanted, limit: AnalysisEngine.maxDepth
      };
      for (const [i, roots] of groups.entries()) {
        const worker = new Worker(url);
        pool.push(worker);
        worker.onmessage = event => receive(i, event.data);
        worker.onerror = worker.onmessageerror = () => receive(i, null);
        worker.postMessage({ ...request, roots });
      }
      if (seconds > 0) this.timer = setTimeout(() => {
        if (pool !== this.pool) return;
        this.cancel();
        if (line.current === position && !position.result)
          report({ ...latest, timedOut: true, nodes: total() });
      }, seconds * 1000);
    } catch {
      receive(0, null);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}
