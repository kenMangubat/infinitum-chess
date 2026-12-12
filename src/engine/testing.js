// One-ply testing bot and analysis suggestions share the active legal move list.
// The worker only ranks options. It never generates moves or changes the board.
function rankOptions({ moves, level = 2 }) {
  if (!moves || !moves.length) return -1;
  const value = { P: 1, N: 3, B: 3, R: 5, Q: 9, W: 10, K: 1000 };
  const noise = level === 1 ? 6 : level === 3 ? 0.05 : 0.25;
  let best = -Infinity;
  let index = -1;
  for (let i = 0; i < moves.length; i++) {
    const move = moves[i];
    const score = (value[move.capture?.toUpperCase()] || 0) +
      (move.promotion ? value[move.promotion] - 1 : 0) +
      (level === 3 && move.virtual ? 0.35 : 0) +
      Math.random() * noise;
    if (score > best) {
      best = score;
      index = i;
    }
  }
  return index;
}

class TestingEngine {
  cancel() {
    this.worker?.terminate();
    this.worker = null;
  }

  request(line, reply, level = 2) {
    this.cancel();
    const position = line.current;
    const moves = line.legal;
    if (!moves.length || !validPosition(position)) return;
    // A self-contained worker also runs when index.html is opened via file://.
    const source = rankOptions.toString() + "\nonmessage = e => postMessage(rankOptions(e.data));";
    const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    let worker;
    try {
      worker = new Worker(url);
    } catch {
      reply(null);
      return;
    } finally {
      URL.revokeObjectURL(url);
    }
    this.worker = worker;
    const finish = index => {
      if (worker !== this.worker) return;
      this.cancel();
      if (line.current === position && line.legal === moves) reply(moves[index] || null);
    };
    worker.onmessage = event => finish(event.data);
    worker.onerror = () => finish(-1);
    worker.postMessage({ moves, level });
  }
}
