const board = document.querySelector(".board");
const preview = document.querySelector("#preview");
const setup = document.querySelector("#setup");
let line = new AnalysisLine();
let human = null;
const engine = new TestingEngine();
const profile = document.querySelector("#profile");
const choice = document.querySelector("#choice");
const turn = document.querySelector("#turn");
const selectRules = document.querySelector("#rules-select");
const suggest = document.querySelector("#suggest");
const agreement = document.querySelector("#agreement");

function botTurn() {
  return human && line.side !== human && line.cursor === line.last && line.legal.length > 0;
}

function interactive() {
  return preview.classList.contains("analysis") && line.legal.length > 0 &&
    (!human || (line.cursor === line.last && !botTurn()));
}
const moves = document.querySelector("#moves");
const moveMenu = document.querySelector("#move-menu");
const moveMenuTitle = document.querySelector("#move-menu-title");
const settings = document.querySelector(".board-settings");
const navigation = document.querySelector(".navigation");
let flipped = false;
let selected = null;
let menuNodeId = null;

function renderTile(x, y) {
  const index = y * 10 + x;
  const analysis = preview.classList.contains("analysis");
  const piece = analysis ? line.current.cells[index] : referenceBoard.rows[y][x];
  const editable = interactive() && piece !== "#";
  const tile = document.createElement(editable ? "button" : "i");

  if (piece === "#") return tile;

  const square = squareName(index);
  tile.className = (x + y) % 2 ? "light-square" : "dark-square";
  if (referenceBoard.zones.has(square)) tile.classList.add("zone");
  if (piece !== ".") tile.dataset.piece = piece;
  if (analysis && (index === line.current.from || index === line.current.to)) tile.classList.add("last-move");
  if (editable) {
    tile.dataset.index = index;
    if (line.legal.some(move => move.from === index)) tile.classList.add("movable");
    tile.setAttribute("aria-label", square + (piece === "." ? "" : " " + piece));
    tile.setAttribute("aria-pressed", selected === index);
  }
  return tile;
}

function showPosition(black) {
  flipped = black;
  const tiles = document.createDocumentFragment();
  const label = text => {
    const span = document.createElement("span");
    span.textContent = text;
    tiles.append(span);
  };
  for (let row = 0; row < 10; row++) {
    const y = black ? 9 - row : row;
    label(10 - y);
    for (let col = 0; col < 10; col++) {
      const x = black ? 9 - col : col;
      tiles.append(renderTile(x, y));
    }
  }
  label("");
  for (const file of black ? "jihgfedcba" : "abcdefghij") label(file);

  board.replaceChildren(tiles);
  board.setAttribute("role", interactive() ? "group" : "img");
  board.setAttribute("aria-label", "Chess Infinitum position, " + (black ? "Black" : "White") + " at bottom");
}
function updateSession() {
  const active = line.rules.experimental;
  selectRules.textContent = active ? "Experimental v0.1" : "Choose rules";
  turn.textContent = line.current.result || (!active ? "Reference only" :
    !line.legal.length ? "No moves" : botTurn() ? "Bot thinking…" : line.side + " to move");
  suggest.hidden = !interactive();
  agreement.hidden = !!human || !line.rules.agreement || !!line.current.result || line.cursor !== line.last;
}

function compute(play) {
  settings.open = false;
  engine.request(line, move => {
    if (!move) {
      turn.textContent = "Worker unavailable";
      return;
    }
    if (play) {
      if (botTurn()) commit(move);
    } else {
      selectSquare(move.from);
      board.querySelector('[data-index="' + move.to + '"]').classList.add("suggested");
      turn.textContent = moveNotation(move, line.legal);
    }
  });
}
suggest.onclick = () => compute(false);
agreement.onclick = () => {
  settings.open = false;
  if (!human && confirm("Have both sides agreed to a draw?") && line.agreeDraw(true, true)) refreshLine();
};

function refreshLine() {
  engine.cancel();
  selected = null;
  showPosition(flipped);
  updateSession();
  if (preview.open && botTurn()) compute(true);
  const previous = moves.querySelector("[aria-current]");
  if (previous) previous.removeAttribute("aria-current");
  const active = moves.querySelector('[data-node="' + line.node.id + '"]');
  if (active) {
    active.setAttribute("aria-current", "step");
    active.scrollIntoView({ block: "nearest" });
  } else {
    moves.scrollTop = 0;
  }
  for (const button of navigation.children) {
    const backwards = ["first", "previous"].includes(button.dataset.step);
    button.disabled = backwards ? !line.node.parent : !line.node.children.length;
  }
}

function moveButton(node, showNum = false) {
  const button = document.createElement("button");
  button.dataset.node = node.id;
  const turnNum = Math.ceil(node.ply / 2);
  const white = node.ply % 2 === 1;
  const prefix = showNum ? turnNum + (white ? "." : "...") + " " : "";
  button.textContent = prefix + node.pos.notation;
  button.setAttribute("aria-label", turnNum + ". " + (white ? "White " : "Black ") + node.pos.notation);
  return button;
}

function renderVariations(branches) {
  const list = document.createElement("div");
  list.className = "variations";
  for (const start of branches) {
    const branch = document.createElement("div");
    branch.className = "variation";
    let inline = document.createElement("div");
    inline.className = "variation-line";
    branch.append(inline);
    let curr = start;
    let needNum = true;
    while (curr) {
      inline.append(moveButton(curr, needNum || curr.ply % 2 === 1));
      needNum = false;
      const alts = curr.children.slice(1);
      if (alts.length) {
        branch.append(renderVariations(alts));
        if (curr.children[0]) {
          inline = document.createElement("div");
          inline.className = "variation-line";
          branch.append(inline);
        }
        needNum = true;
      }
      curr = curr.children[0];
    }
    list.append(branch);
  }
  return list;
}

function renderMoves() {
  const frag = document.createDocumentFragment();
  const makeRow = (turnNum, whiteEl, blackEl) => {
    const row = document.createElement("div");
    row.className = "turn-row";
    const num = document.createElement("span");
    num.className = "turn-num";
    num.textContent = turnNum + ".";
    row.append(num, whiteEl, blackEl);
    return row;
  };
  const dots = () => {
    const span = document.createElement("span");
    span.className = "ellipsis";
    span.textContent = "...";
    return span;
  };

  let curr = line.root.children[0];
  while (curr) {
    const turnNum = Math.ceil(curr.ply / 2);
    const whiteAlts = curr.parent.children.slice(1);
    const black = curr.children[0];
    const blackAlts = curr.children.slice(1);

    if (whiteAlts.length) {
      frag.append(makeRow(turnNum, moveButton(curr), dots()));
      frag.append(renderVariations(whiteAlts));
      if (black) {
        frag.append(makeRow(turnNum, dots(), moveButton(black)));
        if (blackAlts.length) frag.append(renderVariations(blackAlts));
      }
    } else {
      frag.append(makeRow(turnNum, moveButton(curr), black ? moveButton(black) : document.createElement("span")));
      if (black && blackAlts.length) frag.append(renderVariations(blackAlts));
    }
    curr = black ? black.children[0] : null;
  }
  moves.replaceChildren(frag);
}

function selectSquare(index) {
  selected = index;
  for (const tile of board.querySelectorAll("[data-index]")) {
    const square = Number(tile.dataset.index);
    tile.setAttribute("aria-pressed", square === index);
    tile.classList.remove("target", "capture", "suggested");
    const candidate = line.choices(index, square)[0];
    if (candidate) tile.classList.add(candidate.capture ? "capture" : "target");
  }
}

function commit(move) {
  if (line.record(move.from, move.to, move.castle || move.promotion || "")) {
    renderMoves();
    refreshLine();
  }
}

function chooseMove(options) {
  if (options.length === 1) return commit(options[0]);
  const container = document.querySelector("#choices");
  container.replaceChildren();
  const names = { Q: "Queen", R: "Rook", B: "Bishop", N: "Knight" };
  document.querySelector("#choice-title").textContent = options[0].promotion ? "Promote pawn" : "Choose king move";
  for (const move of options) {
    const button = document.createElement("button");
    button.textContent = move.promotion ? names[move.promotion] :
      move.castle ? "Castle " + move.castle + " · " + moveNotation(move, line.legal) : "King move · " + moveNotation(move, line.legal);
    button.onclick = () => {
      choice.close();
      commit(move);
    };
    container.append(button);
  }
  choice.showModal();
}

function pick(index) {
  if (!interactive()) return;
  engine.cancel();
  updateSession();
  // Resolve castling onto the friendly rook's own square before reselection.
  const options = line.choices(selected, index);
  if (options.length) return chooseMove(options);
  selectSquare(index !== selected && line.legal.some(move => move.from === index) ? index : null);
}

// Keep pointer capture on the source tile so taps and drags share pick().
let drag = null;
let suppressClick = false;
board.onclick = event => {
  if (suppressClick && event.detail) return;
  const tile = event.target.closest("[data-index]");
  if (tile) pick(Number(tile.dataset.index));
};
board.onpointerdown = event => {
  if (!event.isPrimary || event.button !== 0) return;
  suppressClick = false;
  const tile = event.target.closest(".movable");
  if (!tile) return;
  tile.setPointerCapture(event.pointerId);
  drag = { tile, id: event.pointerId, x: event.clientX, y: event.clientY };
};
board.onpointermove = event => {
  if (!drag || drag.id !== event.pointerId) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!suppressClick) {
    if (Math.hypot(dx, dy) < 5) return;
    suppressClick = true;
    engine.cancel();
    selectSquare(Number(drag.tile.dataset.index));
    drag.tile.classList.add("dragging");
  }
  drag.tile.style.setProperty("--dx", dx + "px");
  drag.tile.style.setProperty("--dy", dy + "px");
};
board.onlostpointercapture = board.onpointercancel = board.onpointerup = event => {
  if (!drag || drag.id !== event.pointerId) return;
  drag.tile.classList.remove("dragging");
  drag.tile.style.removeProperty("--dx");
  drag.tile.style.removeProperty("--dy");
  drag = null;
  if (!suppressClick || event.type !== "pointerup") return;
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-index]");
  if (target && line.choices(selected, Number(target.dataset.index)).length) pick(Number(target.dataset.index));
  else selectSquare(null);
};

function closeMoveMenu() {
  if (moveMenu.hidden) return;
  moveMenu.hidden = true;
  menuNodeId = null;
  moves.querySelector(".context-target")?.classList.remove("context-target");
}

function openMoveMenu(button, x, y) {
  const id = Number(button.dataset.node);
  const node = line.nodes.get(id);
  if (!node) return;
  closeMoveMenu();
  menuNodeId = id;
  button.classList.add("context-target");
  const turnNum = Math.ceil(node.ply / 2);
  moveMenuTitle.textContent = turnNum + (node.ply % 2 === 1 ? ". " : "... ") + node.pos.notation;
  const editable = !human;
  moveMenu.querySelector('[data-action="promote"]').hidden = !editable || !line.canPromote(id);
  moveMenu.querySelector('[data-action="main"]').hidden = !editable || line.isMainLine(id);
  moveMenu.querySelector('[data-action="delete"]').hidden = !editable;
  moveMenu.hidden = false;
  const rect = moveMenu.getBoundingClientRect();
  const left = Math.min(x, window.innerWidth - rect.width - 8);
  const top = Math.min(y, window.innerHeight - rect.height - 8);
  moveMenu.style.left = Math.max(8, left) + "px";
  moveMenu.style.top = Math.max(8, top) + "px";
}

moves.oncontextmenu = event => {
  const button = event.target.closest("[data-node]");
  if (!button) return;
  event.preventDefault();
  openMoveMenu(button, event.clientX, event.clientY);
};
moves.onscroll = closeMoveMenu;

moveMenu.onclick = async event => {
  const item = event.target.closest("[data-action]");
  if (!item || menuNodeId === null) return;
  const id = menuNodeId;
  const action = item.dataset.action;
  closeMoveMenu();
  if (action === "promote" && line.promoteVariation(id)) {
    renderMoves();
    refreshLine();
  } else if (action === "main" && line.makeMainLine(id)) {
    renderMoves();
    refreshLine();
  } else if (action === "delete" && line.deleteFrom(id)) {
    renderMoves();
    refreshLine();
  } else if (action === "copy") {
    const pgn = line.variationPgn(id);
    try {
      await navigator.clipboard.writeText(pgn);
      turn.textContent = "Copied variation PGN";
    } catch {
      turn.textContent = pgn;
    }
  }
};

function navigate(step) {
  closeMoveMenu();
  if (["first", "previous", "next", "last"].includes(step)) line.step(step);
  else line.goNode(step);
  refreshLine();
}
moves.onclick = event => {
  const move = event.target.closest("[data-node]");
  if (move) navigate(move.dataset.node);
};
navigation.onclick = event => {
  const button = event.target.closest("[data-step]");
  if (button && !button.disabled) navigate(button.dataset.step);
};

preview.addEventListener("keydown", event => {
  if (!preview.classList.contains("analysis")) return;
  const keys = { Home: "first", ArrowLeft: "previous", ArrowRight: "next", End: "last" };
  if (event.key === "Escape" && !moveMenu.hidden) {
    event.preventDefault();
    closeMoveMenu();
  } else if (event.key === "Escape" && settings.open) {
    event.preventDefault();
    settings.open = false;
    settings.querySelector("summary").focus();
  } else if (keys[event.key] && !event.altKey && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    navigate(keys[event.key]);
  }
});
preview.addEventListener("click", event => {
  if (!settings.contains(event.target)) settings.open = false;
  if (!moveMenu.contains(event.target)) closeMoveMenu();
});
for (const button of document.querySelectorAll("[data-flip]")) {
  button.onclick = () => {
    showPosition(!flipped);
    if (settings.open) {
      settings.open = false;
      settings.querySelector("summary").focus();
    }
  };
}
for (const dialog of document.querySelectorAll("dialog[aria-labelledby]")) {
  const close = document.createElement("button");
  close.setAttribute("aria-label", "Close");
  close.innerHTML = '<svg><use href="#close"/></svg>';
  close.onclick = () => dialog.close();
  dialog.querySelector(".row").append(close);
}
function openPreview(analysis, player = null) {
  human = player;
  preview.classList.toggle("analysis", analysis);
  document.querySelector("#preview-title").textContent = human ? "Testing bot" : analysis ? "Analysis Board" : "Starting position";
  settings.open = false;
  preview.showModal();
  if (analysis) refreshLine();
  else showPosition(flipped);
  moves.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
}

for (const button of document.querySelectorAll("[data-open]")) {
  button.onclick = () => {
    const target = button.dataset.open;
    if (target === "analysis") return openPreview(true);
    if (target === "setup") {
      setup.querySelector(flipped ? '[value="black"]' : '[value="white"]').checked = true;
    }
    document.getElementById(target).showModal();
  };
}
document.querySelector("#apply").onclick = () => {
  flipped = setup.querySelector(":checked").value === "black";
  setup.close();
  openPreview(false);
};

// UNVERIFIED: Only an explicit v0.1 start enables provisional play.
const flags = document.querySelector("#flags");
for (const [key, [label]] of Object.entries(ruleOptions)) {
  const input = document.createElement("input");
  input.type = "checkbox";
  input.name = key;
  const row = document.createElement("label");
  row.append(input, label);
  flags.append(row);
}

const safety = flags.querySelector('[name="kingSafety"]');
const safeCastle = flags.querySelector('[name="safeCastle"]');
safety.onchange = () => {
  safeCastle.disabled = safety.checked;
  if (safety.checked) safeCastle.checked = true;
};

let testingBot = false;
function openProfile(withBot) {
  engine.cancel();
  testingBot = withBot;
  const preset = line.rules.experimental ? line.rules : createRules(true);
  for (const input of flags.querySelectorAll("input")) input.checked = preset[input.name];
  safety.onchange();
  document.querySelector("#options").open = false;
  document.querySelector("#reference").hidden = withBot;
  document.querySelector("#experiment").textContent = withBot ? "Start bot game" : "Start v0.1";
  profile.showModal();
}

function startSession(experimental) {
  const options = {};
  for (const input of flags.querySelectorAll("input")) options[input.name] = input.checked;
  line = new AnalysisLine(createRules(experimental, options));
  moves.replaceChildren();
  profile.close();
  if (testingBot) {
    setup.close();
    flipped = setup.querySelector(":checked").value === "black";
    openPreview(true, flipped ? "Black" : "White");
  } else {
    refreshLine();
  }
}

document.querySelector("#bot-start").onclick = () => openProfile(true);
selectRules.onclick = () => openProfile(!!human);
document.querySelector("#reference").onclick = () => startSession(false);
document.querySelector("#experiment").onclick = () => startSession(true);
preview.onclose = () => {
  closeMoveMenu();
  engine.cancel();
  line = new AnalysisLine(line.rules);
  moves.replaceChildren();
  selected = null;
  human = null;
};
profile.onclose = () => {
  if (preview.open && botTurn() && !engine.worker) compute(true);
};
