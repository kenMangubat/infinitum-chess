// Centralized Chess Infinitum movement, Infinitum-zone projection, castling, and check legality.
const straight = [[1,0], [-1,0], [0,1], [0,-1]];
const diagonal = [[1,1], [-1,-1], [-1,1], [1,-1]];
const rays = [...straight, ...diagonal];
const jumps = [[1,2], [2,1], [-1,2], [-2,1], [1,-2], [2,-1], [-1,-2], [-2,-1]];

function step(index, dx, dy) {
  const x = index % 10 + dx;
  const next = index + dx + 10 * dy;
  return x < 0 || x >= 10 || !diagram[next] || diagram[next] === "#" ? -1 : next;
}

function destinations(pos, from) {
  const { cells, side } = pos;
  const piece = cells[from];
  const kind = piece.toUpperCase();
  const moves = new Map();
  const white = side === "White";
  const forward = white ? -1 : 1;
  const friendly = zoneSquares.filter(i => (i >= 50) === white);
  const vacant = friendly.includes(from) ? friendly.filter(i => cells[i] === ".") : [];

  // Only a final destination is recorded. Virtual origins never chain.
  function add(to, virtual) {
    if (to === from || to === -1 || moves.has(to)) return;
    const target = cells[to];
    if (target !== "." && pieceColor(target) === side) return;
    // The opposing King cannot capture the Wizard.
    if (kind === "K" && target.toUpperCase() === "W") return;
    const move = { from, to, piece, capture: target === "." ? null : target, virtual };
    // Pawns promote on the final playable square of their file (never to Wizard).
    if (kind === "P" && step(to, 0, forward) === -1) {
      moves.set(to, ["Q", "R", "B", "N"].map(promotion => ({ ...move, promotion })));
    } else {
      moves.set(to, [move]);
    }
  }

  // Evaluate direct moves first so directly reachable squares stay non-virtual.
  // The piece's actual square stays occupied during virtual-origin ray tracing.
  for (const origin of [from, ...vacant]) {
    const virtual = origin !== from;
    if (kind === "P") {
      const one = step(origin, 0, forward);
      if (one !== -1 && cells[one] === ".") add(one, virtual);
      for (const dx of [-1, 1]) {
        const to = step(origin, dx, forward);
        if (to !== -1 && cells[to] !== ".") add(to, virtual);
      }
      continue;
    }

    const directions = kind === "N" ? jumps : kind === "R" ? straight : kind === "B" ? diagonal : rays;
    for (const [dx, dy] of directions) {
      let to = step(origin, dx, dy);
      while (to !== -1) {
        add(to, virtual);
        if (kind === "N" || kind === "K" || cells[to] !== ".") break;
        to = step(to, dx, dy);
      }
    }
  }
  return [...moves.values()].flat();
}

// Evaluates both direct and Infinitum-projected attacks against a side's King.
function kingAttacked(pos, side) {
  const king = pos.cells.indexOf(side === "White" ? "K" : "k");
  if (king === -1) return false;
  const attacker = { ...pos, side: opposite(side) };
  for (let i = 0; i < pos.cells.length; i++) {
    if (/[a-z]/i.test(pos.cells[i]) && pieceColor(pos.cells[i]) === attacker.side &&
        destinations(attacker, i).some(move => move.to === king)) return true;
  }
  return false;
}

// Five castling configurations on the home rank (mirrored for Black).
const castles = [
  ["K1", 7, 7, 6], ["K2", 7, 6, 5],
  ["Q1", 2, 2, 3], ["Q2", 2, 3, 4], ["Q3", 2, 4, 5]
];

function castleMoves(pos) {
  const { cells, side } = pos;
  const base = side === "White" ? 90 : 0;
  const from = base + 5;
  const piece = side === "White" ? "K" : "k";
  const rook = side === "White" ? "R" : "r";
  if (cells[from] !== piece || pos.castled.includes(side)) return [];
  if (kingAttacked(pos, side)) return [];
  const moves = [];
  for (const [castle, file, kingFile, rookFile] of castles) {
    const rookFrom = base + file;
    if (cells[rookFrom] !== rook || !pos.rookRights.includes(rookFrom)) continue;
    if (/[^.]/.test(cells.slice(Math.min(from, rookFrom) + 1, Math.max(from, rookFrom)))) continue;
    const to = base + kingFile;
    const move = { from, to, piece, castle, rookFrom, rookTo: base + rookFile, virtual: false };
    if (kingAttacked(applyMove(pos, move), side)) continue;
    let blocked = false;
    const delta = Math.sign(to - from);
    for (let i = from + delta; i !== to; i += delta) {
      const transit = cells.split("");
      transit[from] = ".";
      transit[i] = piece;
      if (kingAttacked({ ...pos, cells: transit.join("") }, side)) blocked = true;
    }
    if (blocked) continue;
    moves.push(move);
  }
  return moves;
}

function applyMove(pos, move) {
  const { from, to, piece, promotion, castle, capture } = move;
  const { side } = pos;
  const cells = pos.cells.split("");
  const pawn = piece.toUpperCase() === "P";
  cells[from] = ".";
  cells[to] = ".";
  if (castle) {
    cells[move.rookFrom] = ".";
    cells[move.rookTo] = pos.cells[move.rookFrom];
  }
  cells[to] = promotion ? (side === "White" ? promotion : promotion.toLowerCase()) : piece;
  return {
    from, to, cells: cells.join(""), side: opposite(side),
    result: null,
    quiet: pawn || capture ? 0 : pos.quiet + 1,
    rookRights: pos.rookRights.filter(i => i !== from && i !== to &&
      !(piece.toUpperCase() === "K" && (i >= 90) === (side === "White"))),
    castled: castle && !pos.castled.includes(side) ? [...pos.castled, side] : pos.castled
  };
}

function legalMoves(pos) {
  if (pos.result || !validPosition(pos)) return [];
  const moves = castleMoves(pos);
  for (let from = 0; from < pos.cells.length; from++) {
    const piece = pos.cells[from];
    if (!/[a-z]/i.test(piece) || pieceColor(piece) !== pos.side) continue;
    for (const move of destinations(pos, from)) {
      if (move.capture?.toUpperCase() === "K") continue;
      if (kingAttacked(applyMove(pos, move), pos.side)) continue;
      moves.push(move);
    }
  }
  return moves;
}
