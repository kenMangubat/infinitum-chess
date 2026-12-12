// Official Chess Infinitum board diagram (rank 10 first), matching assets/board/infinitum-boardv1.png.
const referenceBoard = {
  rows: [
    "##rnqknr##",
    "..pbw.bp..",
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
  return "abcdefghij"[index % 10] + (10 - Math.floor(index / 10));
}

const diagram = referenceBoard.rows.join("");
const zoneSquares = [...referenceBoard.zones].map(name =>
  (10 - Number(name.slice(1))) * 10 + "abcdefghij".indexOf(name[0]));
const pieceColor = piece => /[A-Z]/.test(piece) ? "White" : "Black";
const opposite = side => side === "White" ? "Black" : "White";

function initialPosition() {
  return {
    cells: diagram,
    side: "White",
    quiet: 0,
    rookRights: [2, 7, 92, 97],
    castled: []
  };
}

function validPosition(position) {
  const { cells, side } = position;
  return ["White", "Black"].includes(side) && cells.length === 100 &&
    [...cells].every((piece, i) => diagram[i] === "#" ? piece === "#" : /^[.KQRBNWP]$/i.test(piece)) &&
    cells.split("K").length === 2 && cells.split("k").length === 2;
}

function insufficientMaterial(cells) {
  const minors = [];
  for (const ch of cells) {
    if (ch === "." || ch === "#" || ch === "K" || ch === "k") continue;
    const kind = ch.toUpperCase();
    if (kind === "Q" || kind === "W" || kind === "R" || kind === "P") return false;
    minors.push(kind);
    if (minors.length > 1) return false;
  }
  return true;
}

function repetitionKey(pos) {
  return JSON.stringify([
    pos.cells,
    pos.side,
    pos.rookRights,
    pos.castled.slice().sort()
  ]);
}

function moveNotation(move, legal = []) {
  if (move.castle) return (move.castle[0] === "K" ? "O-O-" : "O-O-O-") + move.castle[1];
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
  return prefix + capture + dest + (move.promotion ? "=" + move.promotion : "");
}

// Centralized Chess Infinitum move tree owning variations, snapshots, and adjudication.
class AnalysisLine {
  constructor(start = initialPosition()) {
    if (!validPosition(start)) throw new Error("Invalid starting diagram");
    this.nextId = 1;
    // A custom diagram cannot retain starting castling rights for absent pieces.
    const rootPos = {
      ...start,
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
    if (!moves.length) {
      pos.result = this.inCheck
        ? opposite(pos.side) + " wins · Checkmate"
        : "Draw · Stalemate";
    } else if (insufficientMaterial(pos.cells)) {
      pos.result = "Draw · Insufficient material";
    } else if (ancestors.filter(p => p.key === pos.key).length >= 3) {
      pos.result = "Draw · Threefold repetition";
    } else if (pos.quiet >= 100) {
      pos.result = "Draw · Fifty moves";
    }
    if (!pos.result) this.legal = moves;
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

  record(from, to, choice = "") {
    const move = this.choices(from, to).find(m => (m.castle || m.promotion || "") === choice);
    if (!move) return false;
    const moveKey = from + ":" + to + ":" + choice;
    const existing = this.node.children.find(child => child.moveKey === moveKey);
    if (existing) {
      this.node = existing;
      this.update();
      return true;
    }
    const next = applyMove(this.current, move);
    next.notation = moveNotation(move, this.legal);
    const child = {
      id: this.nextId++,
      ply: this.node.ply + 1,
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
      if (n.ply % 2 === 1) parts.push(Math.ceil(n.ply / 2) + ". " + n.pos.notation);
      else parts.push(n.pos.notation);
    }
    return parts.join(" ");
  }
}
