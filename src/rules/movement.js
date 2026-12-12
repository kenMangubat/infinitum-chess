// UNVERIFIED: Movement for the opt-in development profile only.
const straight = [[1,0], [-1,0], [0,1], [0,-1]];
const diagonal = [[1,1], [-1,-1], [-1,1], [1,-1]];
const rays = [...straight, ...diagonal];
const jumps = [[1,2], [2,1], [-1,2], [-2,1], [1,-2], [2,-1], [-1,-2], [-2,-1]];

function step(index, dx, dy) {
  const x = index % 10 + dx;
  const next = index + dx + 10 * dy;
  return x < 0 || x >= 10 || !diagram[next] || diagram[next] === "#" ? -1 : next;
}

function destinations(pos, from, rules) {
  const { cells, side } = pos;
  const piece = cells[from];
  const kind = piece.toUpperCase();
  if (kind === "P" && !rules.pawns) return [];
  const moves = new Map();
  const white = side === "White";
  const forward = white ? -1 : 1;
  const friendly = zoneSquares.filter(i => (i >= 50) === white);
  const enhanced = rules.zones && friendly.includes(from)
    && (kind !== "P" || rules.zonePawns) && (kind !== "K" || rules.zoneKings);
  const vacant = enhanced ? friendly.filter(i => cells[i] === ".") : [];

  // Only a final destination is recorded. Virtual origins never chain.
  function add(to, extra = {}) {
    if (to === from || to === -1 || moves.has(to)) return;
    const target = cells[to];
    if (target !== "." && pieceColor(target) === side) return;
    if (kind === "K" && target.toUpperCase() === "W") return;
    const move = { from, to, piece, capture: target === "." ? null : target, ...extra };
    if (kind === "P" && rules.promotion && step(to, 0, forward) === -1) {
      moves.set(to, ["Q","R","B","N"].map(promotion => ({ ...move, promotion })));
    } else moves.set(to, [move]);
  }

  if (rules.reposition) for (const to of vacant) add(to);
  for (const origin of [from, ...vacant]) {
    const virtual = origin !== from;
    const at = i => virtual && rules.vacateOrigin && i === from ? "." : cells[i];
    const offer = (to, extra) => {
      if (virtual && friendly.includes(to)) {
        if (cells[to] === "." ? !rules.reposition : !rules.inZoneCapture) return;
      }
      add(to, extra);
    };

    // UNVERIFIED: First double step requires the actual original pawn and file.
    // Optional en passant is limited to the immediate reply from the actual square.
    if (kind === "P") {
      const one = step(origin, 0, forward);
      if (one !== -1 && at(one) === ".") {
        offer(one);
        const two = step(one, 0, forward);
        if (!virtual && rules.doubleStep && pos.freshPawns.includes(from)
            && diagram[from] === piece && two !== -1 && at(two) === ".") {
          offer(two, { passed: one });
        }
      }
      for (const dx of [-1, 1]) {
        const to = step(origin, dx, forward);
        if (to === -1) continue;
        if (at(to) !== ".") offer(to);
        else if (!virtual && rules.enPassant && pos.ep?.target === to &&
            cells[pos.ep.pawn] === (white ? "p" : "P")) {
          offer(to, { epCapture: pos.ep.pawn, capture: cells[pos.ep.pawn] });
        }
      }
      continue;
    }

    const directions = kind === "N" ? jumps : kind === "R" ? straight : kind === "B" ? diagonal : rays;
    for (const [dx,dy] of directions) {
      let to = step(origin, dx, dy);
      while (to !== -1) {
        offer(to);
        if (kind === "N" || kind === "K" || at(to) !== ".") break;
        to = step(to, dx, dy);
      }
    }
  }
  return [...moves.values()].flat();
}

// Test captures on a board with the king present, including virtual attacks.
// Do not recurse through safety checks or treat castling as an attack.
function kingAttacked(pos, side, rules) {
  const king = pos.cells.indexOf(side === "White" ? "K" : "k");
  const attacker = { ...pos, side: opposite(side) };
  for (let i = 0; i < pos.cells.length; i++) {
    if (/[a-z]/i.test(pos.cells[i]) && pieceColor(pos.cells[i]) === attacker.side &&
        destinations(attacker, i, rules).some(move => move.to === king)) return true;
  }
  return false;
}

// UNVERIFIED: Historical endpoints on the home rank, mirrored for Black.
const castles = [
  ["K1", 7, 7, 6], ["K2", 7, 6, 5],
  ["Q1", 2, 2, 3], ["Q2", 2, 3, 4], ["Q3", 2, 4, 5]
];

function castleMoves(pos, rules) {
  const { cells, side } = pos;
  const base = side === "White" ? 90 : 0;
  const from = base + 5;
  const piece = side === "White" ? "K" : "k";
  const rook = side === "White" ? "R" : "r";
  if (!rules.castling || cells[from] !== piece || (rules.onceCastle && pos.castled.includes(side))) return [];
  const moves = [];
  for (const [castle, file, kingFile, rookFile] of castles) {
    if (!rules[castle]) continue;
    const rookFrom = base + file;
    if (cells[rookFrom] !== rook || (rules.unmovedCastle && !pos.rookRights.includes(rookFrom))) continue;
    if (/[^.]/.test(cells.slice(Math.min(from, rookFrom) + 1, Math.max(from, rookFrom)))) continue;
    const to = base + kingFile;
    const move = { from, to, piece, castle, rookFrom, rookTo: base + rookFile };
    if (rules.safeCastle) {
      if (kingAttacked(pos, side, rules) || kingAttacked(applyMove(pos, move), side, rules)) continue;
      let blocked = false;
      const delta = Math.sign(to - from);
      for (let i = from + delta; i !== to; i += delta) {
        const transit = cells.split("");
        transit[from] = ".";
        transit[i] = piece;
        if (kingAttacked({ ...pos, cells: transit.join("") }, side, rules)) blocked = true;
      }
      if (blocked) continue;
    }
    moves.push(move);
  }
  return moves;
}

// Internal transition for generated moves. Callers submit choices through AnalysisLine.record.
function applyMove(pos, move) {
  const { from, to, piece, promotion, castle, capture } = move;
  const { side } = pos;
  const cells = pos.cells.split("");
  const pawn = piece.toUpperCase() === "P";
  const removed = move.epCapture ?? to;
  cells[from] = ".";
  cells[removed] = ".";
  if (castle) {
    cells[move.rookFrom] = ".";
    cells[move.rookTo] = pos.cells[move.rookFrom];
  }
  cells[to] = promotion ? (side === "White" ? promotion : promotion.toLowerCase()) : piece;
  return {
    from, to, cells: cells.join(""), side: opposite(side),
    result: capture?.toUpperCase() === "K" ? side + " wins · King captured" : null,
    quiet: pawn || capture ? 0 : pos.quiet + 1,
    ep: move.passed !== undefined ? { target: move.passed, pawn: to } : null,
    freshPawns: pos.freshPawns.filter(i => i !== from && i !== removed),
    rookRights: pos.rookRights.filter(i => i !== from && i !== to &&
      !(piece.toUpperCase() === "K" && (i >= 90) === (side === "White"))),
    castled: castle && !pos.castled.includes(side) ? [...pos.castled, side] : pos.castled
  };
}

function legalMoves(pos, rules) {
  if (!rules?.experimental || pos.result || !validPosition(pos)) return [];
  const moves = castleMoves(pos, rules);
  for (let from = 0; from < pos.cells.length; from++) {
    const piece = pos.cells[from];
    if (!/[a-z]/i.test(piece) || pieceColor(piece) !== pos.side) continue;
    for (const move of destinations(pos, from, rules)) {
      if (!rules.kingCapture && move.capture?.toUpperCase() === "K") continue;
      if (rules.kingSafety && kingAttacked(applyMove(pos, move), pos.side, rules)) continue;
      moves.push(move);
    }
  }
  return moves;
}
