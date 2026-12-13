// Project starting formation, rank 10 first. The older artwork shows the black Wizard on e9.
const referenceBoard = {
  rows: [
    "##rnqknr##",
    "..pb.wbp..",
    "...p..p...",
    "....pp....",
    "..........",
    "..........",
    "....PP....",
    "...P..P...",
    "..PB.WBP..",
    "##RNQKNR##"
  ],
  zones: new Set(["e2", "f2", "e3", "f3", "e8", "f8", "e9", "f9"])
};

function squareName(index) {
  if (!Number.isInteger(index) || index < 0 || index >= 100) return null;
  return "abcdefghij"[index % 10] + (10 - Math.floor(index / 10));
}

const diagram = referenceBoard.rows.join("");
function squareIndex(name) {
  if (typeof name !== "string" || !/^[a-j](10|[1-9])$/.test(name)) return -1;
  const index = (10 - Number(name.slice(1))) * 10 + "abcdefghij".indexOf(name[0]);
  return diagram[index] === "#" ? -1 : index;
}
const zoneSquares = [...referenceBoard.zones].map(squareIndex);
const pieceColor = piece => /[A-Z]/.test(piece) ? "White" : "Black";
const opposite = side => side === "White" ? "Black" : "White";

function initialPosition({ first = "White", wizards = true } = {}) {
  return {
    cells: wizards ? diagram : diagram.replace(/[wW]/g, "."),
    side: first,
    fresh: 255,
    epPawn: 0,
    epSteps: 0,
    quiet: 0,
    rookRights: [2, 7, 92, 97],
    castled: []
  };
}

function validPosition(position) {
  if (!position) return false;
  const { cells, side, fresh = 255, epPawn = 0, epSteps = 0 } = position;
  if (!["White", "Black"].includes(side) || typeof cells !== "string" || cells.length !== 100 ||
      !Number.isInteger(fresh) || fresh < 0 || fresh > 255 ||
      !Number.isInteger(position.quiet) || position.quiet < 0 ||
      !Array.isArray(position.rookRights) || !Array.isArray(position.castled) ||
      !position.rookRights.every(i => [2, 7, 92, 97].includes(i)) ||
      !position.castled.every(s => ["White", "Black"].includes(s))) return false;
  if (epPawn !== 0 || epSteps !== 0) {
    const step = side === "White" ? 10 : -10;
    const pawn = side === "White" ? "p" : "P";
    const start = epPawn - step * epSteps;
    if (!Number.isInteger(epPawn) || ![2, 3].includes(epSteps) ||
        position.from !== start || position.to !== epPawn || cells[epPawn] !== pawn ||
        diagram[start] !== pawn || position.quiet !== 0) return false;
    for (let i = start; i !== epPawn; i += step) if (cells[i] !== ".") return false;
  }
  const valid = cells.split("W").length <= 2 && cells.split("w").length <= 2 &&
    [...cells].every((piece, i) => diagram[i] === "#" ? piece === "#" : /^[.KQRBNWP]$/i.test(piece)) &&
    cells.split("K").length === 2 && cells.split("k").length === 2;
  if (valid && epSteps) {
    try { core.load(position); } catch { return false; }
  }
  return valid;
}

function repetitionKey(pos) {
  return JSON.stringify([
    pos.cells,
    pos.side,
    pos.rookRights.slice().sort(),
    pos.castled.slice().sort(), pos.fresh ?? 255, pos.epPawn ?? 0, pos.epSteps ?? 0
  ]);
}

function moveNotation(move, legal = []) {
  if (move.castle) return move.castle[0] === "K" ? "O-O" : "O-O-O";
  const piece = move.piece.toUpperCase();
  const dest = squareName(move.to);
  const capture = move.capture ? "x" : "";
  let prefix = "";
  if (piece === "P") {
    if (move.capture) prefix = "abcdefghij"[move.from % 10];
  } else {
    prefix = piece;
    const peers = legal.filter(m =>
      !m.castle && m.piece === move.piece && m.to === move.to && m.from !== move.from
    );
    if (peers.length) {
      const file = move.from % 10;
      const rank = Math.floor(move.from / 10);
      if (peers.every(p => p.from % 10 !== file)) prefix += "abcdefghij"[file];
      else if (peers.every(p => Math.floor(p.from / 10) !== rank)) prefix += (10 - rank);
      else prefix += squareName(move.from);
    }
  }
  const remote = move.captureAt == null || move.enPassant ? "" : "@" + squareName(move.captureAt);
  return prefix + capture + dest + remote + (move.promotion ? "=" + move.promotion : "");
}

// Centralized Chess Infinitum move tree owning variations, snapshots, and adjudication.
class AnalysisLine {
  constructor(start = initialPosition()) {
    if (!validPosition(start)) throw new Error("Invalid starting diagram");
    this.nextId = 1;
    // A custom diagram cannot retain starting castling rights for absent pieces.
    const rootPos = {
      ...start,
      fresh: core.load(start),
      rookRights: start.rookRights.filter(i => start.cells[i] === diagram[i] &&
        (i < 10 ? start.cells[5] === "k" : start.cells[95] === "K"))
    };
    this.root = { id: 0, ply: 0, pos: rootPos, parent: null, children: [], moveKey: "" };
    this.nodes = new Map([[0, this.root]]);
    this.node = this.root;
    this.inCheck = false;
    this.update();
  }

  activeNodes() {
    const chain = [];
    for (let n = this.node; n; n = n.parent) chain.push(n);
    chain.reverse();
    for (let n = this.node.children[0]; n; n = n.children[0]) chain.push(n);
    return chain;
  }

  get positions() { return this.activeNodes().map(n => n.pos); }
  get cursor() { return this.node.ply; }
  get current() { return this.node.pos; }
  get last() { return this.activeNodes().length - 1; }
  get side() { return this.current.side; }

  update() {
    const pos = this.current;
    this.legal = [];
    this.inCheck = validPosition(pos) && kingAttacked(pos, pos.side);
    if (pos.result) return;
    const moves = legalMoves(pos);
    pos.key = repetitionKey(pos);
    const ancestors = [];
    for (let n = this.node; n; n = n.parent) ancestors.push(n.pos);
    const occurrences = ancestors.filter(p => p.key === pos.key).length;
    const result = positionResult(pos, moves.length > 0, this.inCheck, occurrences);
    if (result) pos.result = result;
    else this.legal = moves;
  }

  go(index) {
    const chain = this.activeNodes();
    if (!Number.isInteger(index) || index < 0 || index >= chain.length) return;
    this.node = chain[index];
    this.update();
  }

  goNode(id) {
    const target = this.nodes.get(Number(id));
    if (!target) return;
    this.node = target;
    this.update();
  }

  step(action) {
    if (action === "first") this.node = this.root;
    else if (action === "previous" && this.node.parent) this.node = this.node.parent;
    else if (action === "next" && this.node.children[0]) this.node = this.node.children[0];
    else if (action === "last") while (this.node.children[0]) this.node = this.node.children[0];
    this.update();
  }

  choices(from, to) {
    return this.legal.filter(move => move.from === from && move.to === to);
  }

  record(from, to, choice = "", captureAt) {
    const matches = this.choices(from, to).filter(m => (m.castle || m.promotion || "") === choice &&
      (captureAt === undefined || m.captureAt === captureAt));
    if (matches.length !== 1) return false;
    const move = matches[0];
    const moveKey = [from, to, choice, move.captureAt].join(":");
    const existing = this.node.children.find(child => child.moveKey === moveKey);
    if (existing) {
      this.node = existing;
      this.update();
      return true;
    }
    const next = core.apply(this.current, move);
    next.notation = moveNotation(move, this.legal);
    const child = {
      id: this.nextId++,
      ply: this.node.ply + 1,
      moveNumber: Math.floor((this.node.ply + Number(this.root.pos.side === "Black")) / 2) + 1,
      pos: next,
      parent: this.node,
      children: [],
      moveKey
    };
    this.node.children.push(child);
    this.nodes.set(child.id, child);
    this.node = child;
    this.update();
    if (this.inCheck) {
      next.notation += next.result?.includes("Checkmate") ? "#" : "+";
    }
    return true;
  }

  // UNVERIFIED: Immediate resignation is an opt-in local training convention.
  resign(side, { allowResignation = false } = {}) {
    if (!allowResignation || !["White", "Black"].includes(side) ||
        this.current.result || this.node.children.length) return false;
    this.current.result = opposite(side) + " wins · Resignation";
    this.legal = [];
    return true;
  }

  agreeDraw(white, black) {
    if (!white || !black || this.current.result || this.node.children.length > 0) return false;
    this.current.result = "Draw · Agreement";
    this.legal = [];
    return true;
  }

  variationHead(node) {
    for (let n = node; n && n.parent; n = n.parent) {
      if (n.parent.children[0] !== n) return n;
    }
    return null;
  }

  isMainLine(id) {
    const node = this.nodes.get(Number(id));
    return !!node && !this.variationHead(node);
  }

  canPromote(id) {
    const head = this.variationHead(this.nodes.get(Number(id)));
    return !!head && head.parent.children.indexOf(head) > 1;
  }

  promoteVariation(id) {
    const head = this.variationHead(this.nodes.get(Number(id)));
    if (!head) return false;
    const siblings = head.parent.children;
    const index = siblings.indexOf(head);
    if (index <= 1) return false;
    [siblings[index - 1], siblings[index]] = [siblings[index], siblings[index - 1]];
    return true;
  }

  makeMainLine(id) {
    const node = this.nodes.get(Number(id));
    if (!node) return false;
    let changed = false;
    for (let n = node; n && n.parent; n = n.parent) {
      const siblings = n.parent.children;
      const index = siblings.indexOf(n);
      if (index > 0) {
        siblings.splice(index, 1);
        siblings.unshift(n);
        changed = true;
      }
    }
    return changed;
  }

  deleteFrom(id) {
    const target = this.nodes.get(Number(id));
    if (!target || !target.parent) return false;
    let inSubtree = false;
    for (let n = this.node; n; n = n.parent) {
      if (n === target) { inSubtree = true; break; }
    }
    const siblings = target.parent.children;
    const index = siblings.indexOf(target);
    if (index !== -1) siblings.splice(index, 1);
    const prune = n => {
      this.nodes.delete(n.id);
      for (const child of n.children) prune(child);
    };
    prune(target);
    if (inSubtree) {
      this.node = target.parent;
      this.update();
    }
    return true;
  }

  variationPgn(id) {
    const target = this.nodes.get(Number(id));
    if (!target) return "";
    const chain = [];
    for (let n = target; n && n.parent; n = n.parent) chain.push(n);
    chain.reverse();
    for (let n = target.children[0]; n; n = n.children[0]) chain.push(n);
    const parts = [];
    for (const n of chain) {
      if (n.parent.pos.side === "White") parts.push(n.moveNumber + ". " + n.pos.notation);
      else if (!parts.length) parts.push(n.moveNumber + "... " + n.pos.notation);
      else parts.push(n.pos.notation);
    }
    return parts.join(" ");
  }
}
