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

// On-demand full-game computer analysis (Chess.com Game Review / Lichess Computer Analysis).
// Evaluates every move at its own root position and identical search depth with a warm TT,
// eliminating cross-ply horizon oscillation and resignation/timeout score distortion.
function scoreToWinPct(score, side) {
  const cp = side === "White" ? score : -score;
  if (cp >= 29000) return 100;
  if (cp <= -29000) return 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

function reviewPieceValue(piece) {
  switch ((piece || "").toUpperCase()) {
    case "P": return 100;
    case "N": return 325;
    case "B": return 360;
    case "R": return 525;
    case "Q": return 925;
    case "W": return 1025;
    default: return 0;
  }
}

function isMoveSacrifice(pos, move, apply, moves) {
  const movedVal = reviewPieceValue(pos.cells[move.from]);
  if (movedVal < 325) return false;
  const capSq = move.captureAt ?? move.to;
  const capturedVal = move.capture ? reviewPieceValue(pos.cells[capSq]) : 0;
  if (movedVal - capturedVal < 200) return false;
  const after = apply(pos, move);
  const replies = moves(after);
  for (const reply of replies) {
    if (reply.to !== move.to) continue;
    const attackerVal = reviewPieceValue(after.cells[reply.from]);
    const afterCap = apply(after, reply);
    const recaps = moves(afterCap);
    const canWinBack = recaps.some(rc => rc.to === move.to && attackerVal >= movedVal - 150);
    if (!canWinBack) return true;
  }
  return false;
}

function classifyReviewMove(bestMoverScore, playedMoverScore, playedCode, bestCode, bestNotation, meta = {}) {
  const {
    onlyMove = false,
    evalBefore = 0,
    evalAfter = 0,
    depth = 0,
    secondScore = null,
    sacrifice = false,
    obviousCapture = false
  } = meta;
  if (onlyMove) {
    return {
      tag: "forced",
      winLoss: 0,
      cpLoss: 0,
      accuracy: 100,
      onlyMove: true,
      bestNotation: "",
      evalBefore,
      evalAfter,
      depth
    };
  }
  const beforeWin = scoreToWinPct(bestMoverScore, "White");
  const afterWin = scoreToWinPct(playedMoverScore, "White");
  const winLoss = Math.max(0, beforeWin - afterWin);
  const cpLoss = Math.max(0, bestMoverScore - playedMoverScore);
  const accuracy = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * winLoss) - 3.1669));
  const isTop = Boolean(bestCode && playedCode === bestCode);
  const allowedMate = bestMoverScore > -29000 && playedMoverScore <= -29000;
  const threwMate = bestMoverScore >= 29000 && playedMoverScore < 250;
  const missedMate = bestMoverScore >= 29000 && playedMoverScore < 29000;
  const competitive = Math.abs(bestMoverScore) < 600 || playedMoverScore < 450;

  const secondWin = secondScore !== null ? scoreToWinPct(secondScore, "White") : null;
  const secondWinGap = secondWin !== null ? Math.max(0, beforeWin - secondWin) : 0;
  const secondCpGap = secondScore !== null ? Math.max(0, bestMoverScore - secondScore) : 0;

  let tag = "good";
  const nearBest = isTop || (winLoss <= 0.5 && cpLoss <= 8 && !missedMate);
  if (nearBest) {
    if (sacrifice && playedMoverScore >= -30 && bestMoverScore < 650 && (secondWinGap >= 6.5 || secondCpGap >= 75)) {
      tag = "brilliant";
    } else if (!obviousCapture && playedMoverScore >= -120 && bestMoverScore < 700 && (secondWinGap >= 14.0 || secondCpGap >= 190)) {
      tag = "great";
    } else {
      tag = "best";
    }
  } else if (allowedMate || threwMate || winLoss > 20.0 || (competitive && cpLoss >= 260)) {
    // Classic Miss: failed to capitalize on a big non-mate winning chance while staying roughly equal.
    const wasBigChance = !threwMate && bestMoverScore >= 250 && beforeWin >= 70;
    const stayedPlayable = !allowedMate && playedMoverScore >= -65 && playedMoverScore <= 125;
    tag = (wasBigChance && stayedPlayable) ? "miss" : "blunder";
  } else if (missedMate || winLoss > 10.0 || (competitive && cpLoss >= 130)) {
    const wasBigChance = (missedMate || bestMoverScore >= 260) && beforeWin >= 72;
    const stayedPlayable = playedMoverScore >= -50 && playedMoverScore <= 120;
    tag = (wasBigChance && stayedPlayable) ? "miss" : "mistake";
  } else if (winLoss > 5.0 || (competitive && cpLoss >= 60)) {
    tag = "inaccuracy";
  } else if (winLoss <= 2.2 && cpLoss <= 25) {
    tag = "excellent";
  }
  return {
    tag,
    winLoss,
    cpLoss,
    accuracy,
    onlyMove: false,
    bestNotation: (isTop || ["brilliant", "great", "best"].includes(tag)) ? "" : (bestNotation || ""),
    evalBefore,
    evalAfter,
    depth
  };
}

// Lichess-inspired harmonic + volatility-weighted blend so real blunders are never masked
// by routine opening moves, and forced single-reply moves do not inflate accuracy.
function computeReviewAccuracy(entries) {
  if (!entries.length) return null;
  const graded = entries.filter(e => !e.onlyMove);
  const list = graded.length ? graded : entries;
  let wSum = 0, wAcc = 0, invSum = 0;
  for (const e of list) {
    const winBefore = scoreToWinPct(e.bestMoverScore, "White");
    const sharp = Math.abs(winBefore - 50) < 35;
    const weight = Math.max(0.5, Math.min(12, (sharp ? 2.4 : 1.0) + e.winLoss * (sharp ? 0.22 : 0.12)));
    wSum += weight;
    wAcc += weight * e.accuracy;
    invSum += 1 / Math.max(5, e.accuracy);
  }
  const weightedMean = wAcc / wSum;
  const harmonicMean = list.length / invSum;
  return Math.round(((weightedMean + harmonicMean) / 2) * 10) / 10;
}

function reviewWorkerMain(job) {
  const { module, board, zones, positions, minDepth, maxDepth, budgetMs } = job;
  const workerCore = createCore(module, board, zones, () => {});
  const { api, load, moves, apply, encode } = workerCore;
  const reports = [];
  const history = [];
  const totalMoves = Math.max(0, positions.length - 1);

  for (let i = 0; i < totalMoves; ++i) {
    const pos = positions[i];
    const nextPos = positions[i + 1];
    const playedCode = nextPos.moveCode;
    const sign = pos.side === "White" ? 1 : -1;

    api.beginSearch();
    const startIdx = Math.max(0, history.length - (pos.quiet || 0));
    for (let h = startIdx; h < history.length; ++h) {
      load(history[h]);
      api.remember();
    }
    load(pos);
    const legal = moves(pos);
    if (!legal.length) {
      reports.push({
        bestScore: 0, playedScore: 0, best: 0, bestNotation: "",
        depth: 0, onlyMove: true, sign, secondScore: null, sacrifice: false, obviousCapture: false
      });
      postMessage({ progress: i + 1, total: totalMoves });
      history.push(pos);
      continue;
    }

    const roots = legal.map(encode);
    if (roots.length === 1) {
      let s = 0, dDone = 0;
      for (let d = 1; d <= Math.min(4, minDepth); ++d) {
        load(pos);
        const v = searchRoot(api, d, roots, null);
        if (v === null) break;
        s = v;
        dDone = d;
        if (Math.abs(v) >= 29000) break;
      }
      reports.push({
        bestScore: s, playedScore: s, best: roots[0], bestNotation: "",
        depth: dDone, onlyMove: true, sign, secondScore: null, sacrifice: false, obviousCapture: false
      });
      postMessage({ progress: i + 1, total: totalMoves });
      history.push(pos);
      continue;
    }

    const t0 = performance.now();
    let best = roots[0], bestScore = 0, depth = 0, hint = null;
    for (let d = 1; d <= maxDepth; ++d) {
      load(pos);
      const s = searchRoot(api, d, roots, hint);
      if (s === null) break;
      const codes = new Uint32Array(api.memory.buffer, api.variation(), d);
      best = codes[0] || best;
      bestScore = s;
      depth = d;
      hint = { best, estimate: s };
      if (Math.abs(s) >= 29000) break;
      const elapsed = performance.now() - t0;
      if (d >= minDepth && elapsed >= budgetMs) break;
      if (d === 7 && elapsed >= 120) break;
    }

    let playedScore = bestScore;
    if (playedCode && playedCode !== best && roots.includes(playedCode)) {
      load(pos);
      const ps = searchRoot(api, depth, [playedCode], null);
      if (ps !== null) {
        if (ps > bestScore) {
          bestScore = ps;
          playedScore = ps;
          best = playedCode;
        } else {
          playedScore = ps;
        }
      }
    }

    // When the player found a top-tier move, probe the 2nd-best move with a floor cutoff
    // to detect genuine Great (!) only-moves and Brilliant (!!) piece sacrifices.
    let secondScore = null;
    let sacrifice = false;
    let obviousCapture = false;
    const playedMove = legal.find(m => encode(m) === playedCode);
    if (playedMove && (playedCode === best || bestScore - playedScore <= 8) && roots.length >= 2) {
      const others = roots.filter(r => r !== best);
      const floor = Math.max(-31000, bestScore - 300);
      load(pos);
      const s2 = searchRoot(api, Math.min(depth, 6), others, null, floor);
      secondScore = s2 === null ? floor : s2;
      sacrifice = isMoveSacrifice(pos, playedMove, apply, moves);
      // Simple recaptures of equal/higher value on the previous move's destination square are routine, not Great.
      const capSq = playedMove.captureAt ?? playedMove.to;
      const capVal = playedMove.capture ? reviewPieceValue(pos.cells[capSq]) : 0;
      const movedVal = reviewPieceValue(pos.cells[playedMove.from]);
      obviousCapture = Boolean(playedMove.capture && playedMove.to === pos.to && capVal >= movedVal - 100);
    }

    let bestNotation = "";
    if (best && best !== playedCode) {
      const bestMove = legal.find(m => encode(m) === best);
      if (bestMove) {
        const afterBest = apply(pos, bestMove);
        const check = api.inCheck(Number(afterBest.side === "Black"));
        bestNotation = moveNotation(bestMove, legal) + (check ? (api.legal() ? "+" : "#") : "");
      }
    }
    reports.push({
      bestScore, playedScore, best, bestNotation, depth, onlyMove: false, sign,
      secondScore, sacrifice, obviousCapture
    });
    postMessage({ progress: i + 1, total: totalMoves });
    history.push(pos);
  }
  postMessage({ done: true, reports });
}

class GameReviewer {
  worker = null;

  cancel() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }

  run(line, onProgress, onComplete, { minDepth = 6, maxDepth = 8, budgetMs = 260 } = {}) {
    this.cancel();
    const chain = [];
    for (let n = line.root; n; n = n.children[0]) chain.push(n);
    if (chain.length < 2) return onComplete(null);
    const positions = chain.map(n => n.pos);
    const source = [squareName, moveNotation, createCore, searchRoot, reviewPieceValue, isMoveSacrifice, reviewWorkerMain]
      .map(fn => fn.toString()).join("\n") +
      "\nonmessage = e => reviewWorkerMain(e.data);";
    const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    let worker;
    try {
      worker = new Worker(url);
    } catch {
      return onComplete(null);
    } finally {
      URL.revokeObjectURL(url);
    }
    this.worker = worker;
    worker.onerror = worker.onmessageerror = () => {
      if (worker !== this.worker) return;
      this.cancel();
      onComplete(null);
    };
    worker.onmessage = ({ data }) => {
      if (worker !== this.worker) return;
      if (data.progress !== undefined) {
        onProgress(data.progress, data.total);
        return;
      }
      if (!data.done) return;
      this.cancel();
      const { reports } = data;
      const byNode = new Map();
      const entries = { White: [], Black: [] };
      const summary = {
        White: { accuracy: null, count: 0, brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, forced: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0 },
        Black: { accuracy: null, count: 0, brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, forced: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0 }
      };
      let minD = Infinity, maxD = 0;
      for (let i = 1; i < chain.length; ++i) {
        const node = chain[i];
        const mover = chain[i - 1].pos.side;
        const rep = reports[i - 1];
        const evalBefore = rep.bestScore ? rep.sign * rep.bestScore : 0;
        const evalAfter = rep.playedScore ? rep.sign * rep.playedScore : 0;
        if (rep.depth && !rep.onlyMove) {
          maxD = Math.max(maxD, rep.depth);
          if (Math.abs(rep.bestScore) < 29000) minD = Math.min(minD, rep.depth);
        }
        const info = classifyReviewMove(
          rep.bestScore,
          rep.playedScore,
          node.pos.moveCode,
          rep.best,
          rep.bestNotation,
          {
            onlyMove: rep.onlyMove,
            evalBefore,
            evalAfter,
            depth: rep.depth,
            secondScore: rep.secondScore,
            sacrifice: rep.sacrifice,
            obviousCapture: rep.obviousCapture
          }
        );
        byNode.set(node.id, info);
        entries[mover].push({ ...info, bestMoverScore: rep.bestScore });
        const bucket = summary[mover];
        bucket.count++;
        bucket[info.tag]++;
      }
      for (const side of ["White", "Black"]) {
        summary[side].accuracy = computeReviewAccuracy(entries[side]);
      }
      if (!Number.isFinite(minD)) minD = maxD;
      const depthRange = maxD ? (minD === maxD ? String(maxD) : minD + "–" + maxD) : "";
      onComplete({ byNode, summary, depthRange, rootId: line.root.id });
    };
    worker.postMessage({
      module: infinitumModule,
      board: diagram,
      zones: zoneSquares,
      positions,
      minDepth,
      maxDepth,
      budgetMs
    });
  }
}
