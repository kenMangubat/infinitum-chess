// Percentages are sampling targets, not quotas. If a suitable move doesn't
// exist the bot plays a stronger one. Scores are always from the mover's side.
const botProfiles = {
  1: { depth: 3, blunder: 12, mistake: 18, inaccuracy: 25, tolerance: 35 },
  2: { depth: 4, blunder: 5, mistake: 10, inaccuracy: 20, tolerance: 20 },
  3: { depth: 5, blunder: 2, mistake: 5, inaccuracy: 13, tolerance: 10 }
};

function lossRange(profile, roll) {
  if (roll < profile.blunder) return [250, 350];
  if (roll < profile.blunder + profile.mistake) return [120, 249];
  if (roll < profile.blunder + profile.mistake + profile.inaccuracy) return [50, 119];
  return [0, profile.tolerance];
}

// Runs entirely in a worker. Search a full reply first so a short clock
// never falls back to choosing the largest immediate capture.
function searchBot(request, publish, random = Math.random) {
  const { position, roots, profile, hint } = request;
  const { api } = prepareSearch(request);
  const sign = position.side === "White" ? 1 : -1;
  const root = new Uint32Array(api.memory.buffer, api.output(), 1);
  const pv = new Uint32Array(api.memory.buffer, api.variation(), 1);
  const checked = api.inCheck(Number(position.side === "Black"));
  let best;
  for (let depth = 2; depth <= profile.depth; ++depth) {
    const score = sign * api.iteration(depth, 0);
    best = { code: pv[0], score, depth };
    if (Math.abs(score) === 29999 || roots.length === 1) return best;
    publish(best);
  }

  // Never introduce errors into hints, check evasions or forced mate lines.
  if (hint || checked || Math.abs(best.score) > 29000) return best;
  const [min, max] = lossRange(profile, random() * 100);
  if (!min && random() < 0.65) return best;

  function scoreMove(code, depth) {
    root[0] = code;
    return sign * api.iteration(depth, 1);
  }

  // Screen all alternatives against a reply plus quiescence. Then verify
  // shortlisted moves at full strength instead of playing by shallow score.
  const shallow = roots.map(code => ({ code, score: scoreMove(code, 2) }));
  const peak = Math.max(...shallow.map(m => m.score));
  const target = min + random() * (max - min);
  const choices = shallow.filter(m => m.code !== best.code &&
    peak - m.score <= 350 && Math.abs(m.score) < 29000);
  choices.sort((a, b) => Math.abs(peak - a.score - target) - Math.abs(peak - b.score - target));

  let fallback = best;
  for (const { code } of choices.slice(0, 6)) {
    const score = scoreMove(code, best.depth);
    const loss = best.score - score;
    if (loss > max || score < -29000) continue;
    const candidate = { code, score, depth: best.depth };
    if (loss <= 0 || loss >= min) return candidate;
    if (loss > best.score - fallback.score) fallback = candidate;
  }
  return fallback;
}

class TestingEngine {
  cancel() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.worker?.terminate();
    this.worker = null;
  }

  request(line, reply, level = 2, { hint = false, budgetMs = 1000 } = {}) {
    this.cancel();
    const position = line.current;
    const moves = line.legal;
    if (position.result || !moves.length || !validPosition(position)) return;
    const legal = new Map(moves.map(move => [core.encode(move), move]));
    const source = [createCore, prepareSearch, lossRange, searchBot]
      .map(fn => fn.toString()).join("\n") +
      "\nonmessage = e => postMessage({ ...searchBot(e.data, value => postMessage(value)), done: true });";
    const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    try {
      const worker = this.worker = new Worker(url);
      let latest = null;
      let expired = false;
      const finish = () => {
        if (worker !== this.worker) return;
        this.cancel();
        if (line.current === position && line.legal === moves && !position.result) reply(latest);
      };
      worker.onmessage = ({ data }) => {
        if (worker !== this.worker) return;
        const move = legal.get(data?.code);
        if (!move) return finish();
        latest = move;
        if (expired || data.done) finish();
      };
      worker.onerror = worker.onmessageerror = finish;
      this.timer = setTimeout(() => {
        expired = true;
        if (latest) finish();
      }, budgetMs);
      worker.postMessage({
        ...searchPosition(line), roots: [...legal.keys()], profile: botProfiles[level] || botProfiles[2], hint
      });
    } catch {
      this.cancel();
      reply(null);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}
