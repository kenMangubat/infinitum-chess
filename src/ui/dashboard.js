const board = document.querySelector(".board");
const arrowLayer = document.querySelector(".board-arrows");
const preview = document.querySelector("#preview");
const dashboardTitle = document.title;
const setup = document.querySelector("#setup");
let line = null;
let human = null;
let activeMatch = null;
const levelNames = { 1: "Casual", 2: "Club", 3: "Focused" };
const engine = new TestingEngine();
const analyzer = new AnalysisEngine();
const enginePanel = document.querySelector("#analysis-engine");
const engineToggle = document.querySelector("#engine-toggle");
const scoreEl = document.querySelector("#engine-score");
const depthEl = document.querySelector("#engine-depth");
const nodeCount = document.querySelector("#engine-nodes");
const variationEl = document.querySelector("#engine-line");
const evaluation = document.querySelector("#evaluation");
let engineLines = [];
let analyzedPosition = null;
const choice = document.querySelector("#choice");
const turn = document.querySelector("#turn");
const suggest = document.querySelector("#suggest");
const gameActions = document.querySelector("#game-actions");
const gameConfirm = document.querySelector("#game-confirm");
const gameResult = document.querySelector("#game-result");
const playAgain = document.querySelector("#play-again");
const confirmAction = document.querySelector("#confirm-action");

// Reuse one player so fast navigation replaces the previous sound.
const gameAudio = new Audio();
gameAudio.volume = 0.7;
const moveSounds = new WeakMap();

function playSound(cue) {
  gameAudio.src = "assets/sounds/" + cue + ".wav";
  gameAudio.play().catch(() => {
    // Playback can be blocked by the browser or interrupted by a newer cue.
  });
}

function moveSound(move, mover) {
  const result = line.current.result;
  if (result?.includes("Checkmate")) return "checkmate";
  if (result?.includes("Stalemate")) return "stalemate";
  if (result) return "game_end";
  if (line.inCheck) return "check";
  if (move.promotion) return "promote";
  if (move.castle) return "castle";
  if (move.capture) return "capture";
  return human && mover !== human ? "move_opponent" : "move_self";
}

function liveGame() {
  return human && clockState && !clockState.position.result;
}

function botTurn() {
  return human && line.side !== human && line.cursor === line.last && line.legal.length > 0;
}

function interactive() {
  return preview.open && line.legal.length > 0 &&
    (!human || (line.cursor === line.last && !botTurn()));
}
const moves = document.querySelector("#moves");
const clocksEl = document.querySelector("#clocks");
const tcPresetsEl = document.querySelector("#tc-presets");
const moveMenu = document.querySelector("#move-menu");
const moveMenuTitle = document.querySelector("#move-menu-title");
const settings = document.querySelector(".board-settings");
const navigation = document.querySelector(".navigation");
let flipped = false;
let selected = null;
let menuNodeId = null;
let botTimer = null;
let pendingSlide = null;
const boardMarks = new Map();  // square index -> color name
const boardArrows = new Map(); // "from:to" -> { from, to, color }
let arrowDrag = null;

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const botPaceRanges = { 1: [550, 900], 2: [750, 1200], 3: [950, 1450] };
const markColors = {
  orange: { sq: "rgba(235, 97, 80, 0.62)", arrow: "#ffaa00" },
  engine: { arrow: "#53dfb2" },
  alternative: { arrow: "#26364d" },
  green:  { sq: "rgba(114, 198, 92, 0.58)", arrow: "#4eb857" },
  blue:   { sq: "rgba(82, 176, 220, 0.58)", arrow: "#3b9dd9" },
  red:    { sq: "rgba(255, 170, 0, 0.58)", arrow: "#e5534b" }
};

function annotationColor(event) {
  if (event.shiftKey) return "green";
  if (event.altKey) return "blue";
  if (event.ctrlKey || event.metaKey) return "red";
  return "orange";
}

function clearAnnotations() {
  if (!boardMarks.size && !boardArrows.size && !arrowDrag) return;
  boardMarks.clear();
  boardArrows.clear();
  arrowDrag = null;
  for (const tile of board.querySelectorAll(".marked")) {
    tile.classList.remove("marked");
    tile.style.removeProperty("--mark");
  }
  renderArrows();
}

const timeControls = {
  bullet: [
    { id: "1+0", label: "1 min", base: 60, inc: 0 },
    { id: "1+1", label: "1 | 1", base: 60, inc: 1 },
    { id: "2+1", label: "2 | 1", base: 120, inc: 1 }
  ],
  blitz: [
    { id: "3+0", label: "3 min", base: 180, inc: 0 },
    { id: "3+2", label: "3 | 2", base: 180, inc: 2 },
    { id: "5+0", label: "5 min", base: 300, inc: 0 }
  ],
  rapid: [
    { id: "10+0", label: "10 min", base: 600, inc: 0 },
    { id: "10+5", label: "10 | 5", base: 600, inc: 5 },
    { id: "15+10", label: "15 | 10", base: 900, inc: 10 }
  ]
};
let selectedTc = timeControls.blitz[1];
let clockState = null;
let clockInterval = null;

function renderTcPresets(category) {
  const presets = timeControls[category] || timeControls.blitz;
  if (!presets.some(p => p.id === selectedTc.id)) selectedTc = presets[0];
  tcPresetsEl.replaceChildren();
  for (const preset of presets) {
    const label = document.createElement("label");
    label.className = "tc-chip";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "tc-preset";
    input.value = preset.id;
    input.checked = preset.id === selectedTc.id;
    input.onchange = () => { selectedTc = preset; };
    label.append(input, preset.label);
    tcPresetsEl.append(label);
  }
}
for (const radio of setup.querySelectorAll('input[name="tc-cat"]')) {
  radio.onchange = () => renderTcPresets(radio.value);
}
renderTcPresets("blitz");

function formatClock(ms) {
  const clamped = Math.max(0, ms);
  const totalSec = Math.floor(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (clamped < 20000) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return mins + ":" + String(secs).padStart(2, "0") + "." + tenths;
  }
  return mins + ":" + String(secs).padStart(2, "0");
}

function stopClocks() {
  if (clockInterval !== null) {
    clearInterval(clockInterval);
    clockInterval = null;
  }
}

function updateClockDisplay() {
  clocksEl.hidden = !human || !clockState;
  if (clocksEl.hidden) return;
  for (const side of ["White", "Black"]) {
    const box = clocksEl.querySelector('[data-clock="' + side + '"]');
    if (!box) continue;
    const ms = clockState[side];
    const label = box.querySelector(".clock-time");
    const time = formatClock(ms);
    if (label.textContent !== time) label.textContent = time;
    box.classList.toggle("active", liveGame() && clockState.position.side === side);
    box.classList.toggle("low", ms < 20000);
  }
}

function startClocks(tc) {
  stopClocks();
  clockState = { position: line.current, White: tc.base * 1000, Black: tc.base * 1000, inc: tc.inc * 1000, lastTick: performance.now() };
  updateClockDisplay();
  clockInterval = setInterval(() => {
    if (!preview.open || !liveGame()) {
      stopClocks();
      updateClockDisplay();
      return;
    }
    if (gameConfirm.open) return;
    const now = performance.now();
    const dt = now - clockState.lastTick;
    clockState.lastTick = now;
    const active = clockState.position.side;
    clockState[active] = Math.max(0, clockState[active] - dt);
    if (clockState[active] <= 0) {
      choice.close();
      line.step("last");
      line.current.result = opposite(active) + " wins · Time out";
      playSound("game_end");
      line.legal = [];
      refreshLine();
      showGameResult("Time out");
      return;
    }
    updateClockDisplay();
  }, 100);
}

function cancelBot() {
  if (botTimer !== null) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  engine.cancel();
}

function squareCenter(index, boardRect) {
  const tile = board.querySelector('[data-square="' + index + '"]');
  if (!tile) return null;
  const r = tile.getBoundingClientRect();
  return {
    x: r.left - boardRect.left + r.width / 2,
    y: r.top - boardRect.top + r.height / 2,
    size: r.width
  };
}

function buildArrowElements(bRect, from, to, colorName, opacity = 0.8) {
  const a = squareCenter(from, bRect);
  const b = squareCenter(to, bRect);
  if (!a || !b || from === to) return null;

  const ns = "http://www.w3.org/2000/svg";
  const g = document.createElementNS(ns, "g");
  const fill = (markColors[colorName] || markColors.orange).arrow;
  g.setAttribute("opacity", opacity);

  const size = a.size;
  const shaftW = size * 0.17;
  const headW = size * 0.44;
  const headL = size * 0.38;
  const tipInset = size * 0.06;

  const fx = from % 10, fy = Math.floor(from / 10);
  const tx = to % 10, ty = Math.floor(to / 10);
  const isKnight = (Math.abs(fx - tx) === 1 && Math.abs(fy - ty) === 2) ||
                   (Math.abs(fx - tx) === 2 && Math.abs(fy - ty) === 1);

  let tipX = b.x, tipY = b.y, ux, uy, baseX, baseY;
  if (isKnight) {
    const cornerX = Math.abs(fx - tx) === 2 ? b.x : a.x;
    const cornerY = Math.abs(fx - tx) === 2 ? a.y : b.y;
    const dx = b.x - cornerX, dy = b.y - cornerY;
    const len = Math.hypot(dx, dy) || 1;
    ux = dx / len; uy = dy / len;
    tipX = b.x - ux * tipInset;
    tipY = b.y - uy * tipInset;
    baseX = tipX - ux * headL;
    baseY = tipY - uy * headL;

    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", `M ${a.x} ${a.y} L ${cornerX} ${cornerY} L ${baseX} ${baseY}`);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", fill);
    path.setAttribute("stroke-width", shaftW);
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    g.append(path);
  } else {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    ux = dx / len; uy = dy / len;
    tipX = b.x - ux * tipInset;
    tipY = b.y - uy * tipInset;
    baseX = tipX - ux * headL;
    baseY = tipY - uy * headL;

    const startX = a.x + ux * (size * 0.12);
    const startY = a.y + uy * (size * 0.12);
    const lineEl = document.createElementNS(ns, "line");
    lineEl.setAttribute("x1", startX);
    lineEl.setAttribute("y1", startY);
    lineEl.setAttribute("x2", baseX);
    lineEl.setAttribute("y2", baseY);
    lineEl.setAttribute("stroke", fill);
    lineEl.setAttribute("stroke-width", shaftW);
    lineEl.setAttribute("stroke-linecap", "round");
    g.append(lineEl);
  }

  const px = -uy * (headW / 2);
  const py = ux * (headW / 2);
  const head = document.createElementNS(ns, "polygon");
  head.setAttribute("points", `${tipX},${tipY} ${baseX + px},${baseY + py} ${baseX - px},${baseY - py}`);
  head.setAttribute("fill", fill);
  g.append(head);
  return g;
}

// A board update and several engine replies can arrive in one frame.
let arrowFrame = null;
function renderArrows() {
  if (arrowFrame === null) arrowFrame = requestAnimationFrame(paintArrows);
}

function paintArrows() {
  arrowFrame = null;
  if (!preview.open) return;
  if (!engineLines.length && !boardArrows.size && !arrowDrag) {
    arrowLayer.replaceChildren();
    return;
  }
  const bRect = board.getBoundingClientRect();
  if (!bRect.width || !bRect.height) return;
  const frag = document.createDocumentFragment();
  // Paint the strongest suggestion last, below the player's annotations.
  for (let i = engineLines.length - 1; i >= 0; --i) {
    const { from, to } = engineLines[i].move;
    const el = i === 0 ? buildArrowElements(bRect, from, to, "engine")
      : buildArrowElements(bRect, from, to, "alternative", 0.5);
    if (el) frag.append(el);
  }
  for (const arrow of boardArrows.values()) {
    const el = buildArrowElements(bRect, arrow.from, arrow.to, arrow.color);
    if (el) frag.append(el);
  }
  if (arrowDrag && arrowDrag.to !== null && arrowDrag.to !== arrowDrag.from) {
    const el = buildArrowElements(bRect, arrowDrag.from, arrowDrag.to, arrowDrag.color, 0.58);
    if (el) frag.append(el);
  }
  arrowLayer.setAttribute("viewBox", `0 0 ${bRect.width} ${bRect.height}`);
  arrowLayer.replaceChildren(frag);
}

function animateSlide(slide) {
  if (!slide || reducedMotion.matches) return;
  const pairs = [[slide.from, slide.to, slide.fromRect, slide.piece]];
  if (slide.rookFrom !== undefined && slide.rookFromRect) {
    pairs.push([slide.rookFrom, slide.rookTo, slide.rookFromRect, "R"]);
  }
  for (const [from, to, fromRect, piece] of pairs) {
    const tile = board.querySelector('[data-square="' + to + '"]');
    if (!tile || !fromRect) continue;
    const toRect = tile.getBoundingClientRect();
    const dx = fromRect.left - toRect.left;
    const dy = fromRect.top - toRect.top;
    if (!dx && !dy) continue;
    const kind = piece.toUpperCase();
    const dist = kind === "N" ? 2.0 : Math.hypot((to % 10) - (from % 10), Math.floor(to / 10) - Math.floor(from / 10));
    const duration = Math.min(170 + dist * 22, 320);
    tile.style.setProperty("--sx", dx + "px");
    tile.style.setProperty("--sy", dy + "px");
    tile.style.setProperty("--sd", Math.round(duration) + "ms");
    tile.classList.add("sliding");
    tile.onanimationend = () => {
      tile.onanimationend = null;
      tile.classList.remove("sliding");
      tile.style.removeProperty("--sx");
      tile.style.removeProperty("--sy");
      tile.style.removeProperty("--sd");
    };
  }
}

function renderTile(x, y, movable) {
  const index = y * 10 + x;
  const piece = line.current.cells[index];
  const editable = interactive() && piece !== "#";
  const tile = document.createElement(editable ? "button" : "i");

  if (piece === "#") return tile;

  const square = squareName(index);
  tile.className = (x + y) % 2 ? "light-square" : "dark-square";
  tile.dataset.square = index;
  if (referenceBoard.zones.has(square)) tile.classList.add("zone");
  if (boardMarks.has(index)) {
    tile.classList.add("marked");
    tile.style.setProperty("--mark", (markColors[boardMarks.get(index)] || markColors.orange).sq);
  }
  if (piece !== ".") tile.dataset.piece = piece;
  if (index === line.current.from || index === line.current.to) tile.classList.add("last-move");
  if (line.inCheck &&
      ((line.side === "White" && piece === "K") || (line.side === "Black" && piece === "k"))) {
    tile.classList.add("in-check");
  }
  if (editable) {
    tile.dataset.index = index;
    if (movable.has(index)) tile.classList.add("movable");
    tile.setAttribute("aria-label", square + (piece === "." ? "" : " " + piece));
    tile.setAttribute("aria-pressed", selected === index);
  }
  return tile;
}

function showPosition(black) {
  drag = null;
  arrowDrag = null;
  const movable = new Set(line.legal.map(move => move.from));
  flipped = black;
  evaluation.classList.toggle("flipped", black);
  if (human) {
    const bottom = black ? "Black" : "White";
    for (const clock of clocksEl.children) {
      clock.classList.toggle("bottom", clock.dataset.clock === bottom);
    }
  }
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
      tiles.append(renderTile(x, y, movable));
    }
  }
  label("");
  for (const file of black ? "jihgfedcba" : "abcdefghij") label(file);

  board.replaceChildren(tiles);
  board.setAttribute("role", interactive() ? "group" : "img");
  board.setAttribute("aria-label", "Chess Infinitum position, " + (black ? "Black" : "White") + " at bottom");
  if (selected !== null) selectSquare(selected);
  renderArrows();
}
function updateSession() {
  turn.textContent = line.current.result ||
    (!line.legal.length ? "No moves" : botTurn() ? "Bot thinking…" :
      line.side + " to move" + (line.inCheck ? " · Check" : ""));
  gameActions.hidden = !liveGame();
  suggest.hidden = !human || !interactive();
}

function compute(play) {
  settings.open = false;
  cancelBot();
  const startedAt = performance.now();
  const [minMs, maxMs] = botPaceRanges[activeMatch.level] || botPaceRanges[2];
  const pace = minMs + Math.random() * (maxMs - minMs);
  const allowance = clockState[line.side] / 30 + clockState.inc / 2;
  const targetDelay = play ? Math.min(pace, allowance) : 0;
  engine.request(line, move => {
    if (!move) {
      turn.textContent = "Worker unavailable";
      return;
    }
    if (play) {
      const wait = Math.max(0, targetDelay - (performance.now() - startedAt));
      botTimer = setTimeout(() => {
        botTimer = null;
        if (preview.open && botTurn()) commit(move, true);
      }, wait);
    } else {
      selectSquare(move.from);
      board.querySelector('[data-index="' + move.to + '"]').classList.add("suggested");
      turn.textContent = moveNotation(move, line.legal);
    }
  }, play ? activeMatch.level : 3, { hint: !play, budgetMs: play ? targetDelay : 1000 });
}
suggest.onclick = () => compute(false);

function showEvaluation(text, balance) {
  scoreEl.textContent = text;
  evaluation.style.setProperty("--white", (50 + 50 * balance) + "%");
  const description = text ? "Evaluation from White’s perspective: " + text : "Evaluating position";
  evaluation.setAttribute("aria-label", description);
  evaluation.title = description;
}

function showNodes(nodes) {
  const count = nodes < 1000 ? nodes : nodes < 1000000 ? (nodes / 1000).toFixed(1) + "K" :
    nodes < 1e9 ? (nodes / 1e6).toFixed(2) + "M" : (nodes / 1e9).toFixed(2) + "B";
  nodeCount.textContent = count + " nodes";
}

function stopAnalysis(restarting = false) {
  if (!restarting) analyzer.cancel();
  nodeCount.textContent = "";
  analyzedPosition = null;
  engineLines = [];
  enginePanel.hidden = evaluation.hidden = true;
  preview.classList.remove("evaluating");
}

const engineSettings = document.querySelector("#engine-settings");
const engineOptions = document.querySelector("#engine-options");
const searchTime = document.querySelector("#search-time");
const lineCount = document.querySelector("#multi-lines");
const threadCount = document.querySelector("#threads");
threadCount.max = Math.min(4, navigator.hardwareConcurrency || 1);
threadCount.disabled = threadCount.max === "1";

function expandEngineSettings(open) {
  engineSettings.setAttribute("aria-expanded", String(open));
  engineOptions.hidden = !open;
}
engineSettings.onclick = () => expandEngineSettings(engineOptions.hidden);
for (const slider of engineOptions.querySelectorAll("input")) {
  slider.oninput = () => {
    const value = slider === searchTime ? (slider.valueAsNumber ? slider.value + "s" : "∞") :
      slider.value + " / " + slider.max;
    slider.nextElementSibling.textContent = value;
    slider.setAttribute("aria-valuetext", value === "∞" ? "No time limit" : value);
  };
  slider.oninput();
  slider.onchange = () => {
    analyzedPosition = null;
    syncAnalysis();
  };
}

function scoreLabel(score) {
  const sign = score < 0 ? "−" : score > 0 ? "+" : "";
  const magnitude = Math.abs(score);
  return sign + (magnitude > 29000 ? "M" + Math.ceil((30000 - magnitude) / 2) : (magnitude / 100).toFixed(2));
}

function syncAnalysis() {
  if (human || !preview.open) return;
  const enabled = engineToggle.getAttribute("aria-checked") === "true";
  if (enabled && analyzedPosition === line.current && !line.current.result) return;
  stopAnalysis(enabled && !line.current.result);
  enginePanel.hidden = false;
  evaluation.hidden = !enabled;
  preview.classList.toggle("evaluating", enabled);
  enginePanel.classList.remove("thinking");
  depthEl.textContent = enabled ? "" : "Off";
  variationEl.textContent = "";
  variationEl.removeAttribute("title");
  showEvaluation("", 0);
  renderArrows();
  if (!enabled) return;
  if (line.current.result) {
    const result = line.current.result;
    const winner = result.startsWith("White wins") ? 1 : result.startsWith("Black wins") ? -1 : 0;
    showEvaluation(winner === 1 ? "1–0" : winner === -1 ? "0–1" : "½–½", winner);
    depthEl.textContent = "Game over";
    return;
  }
  analyzedPosition = line.current;
  enginePanel.classList.add("thinking");
  depthEl.textContent = "Searching…";
  const options = { seconds: searchTime.valueAsNumber, lines: lineCount.valueAsNumber, threads: threadCount.valueAsNumber };
  let lastProgress = 0;
  analyzer.request(line, data => {
    if (!preview.open || human || analyzedPosition !== line.current) return;
    enginePanel.classList.toggle("thinking", !!data && !data.timedOut && data.depth < AnalysisEngine.maxDepth);
    engineLines = data?.variations?.slice(0, options.lines) ?? [];
    renderArrows();
    if (!data) {
      depthEl.textContent = "Unavailable";
      variationEl.textContent = "";
      evaluation.hidden = true;
      showEvaluation("", 0);
      return;
    }
    showNodes(data.nodes);
    if (!data.depth) {
      depthEl.textContent = "Time limit";
      return;
    }
    const { depth, score } = data;
    depthEl.textContent = "Depth " + depth + " / " + AnalysisEngine.maxDepth;
    showEvaluation(scoreLabel(score), Math.tanh(score / 500));
    variationEl.textContent = variationEl.title = engineLines.map(pv =>
      (options.lines > 1 ? scoreLabel(pv.score) + "   " : "") + pv.continuation.join("  ")
    ).join("\n");
  }, nodes => {
    const now = performance.now();
    if (now - lastProgress < 100) return;
    lastProgress = now;
    showNodes(nodes);
  }, options);
}
engineToggle.onclick = () => {
  engineToggle.setAttribute("aria-checked", String(engineToggle.getAttribute("aria-checked") !== "true"));
  syncAnalysis();
};

function refreshLine() {
  cancelBot();
  clearAnnotations();
  selected = null;
  const slide = pendingSlide;
  pendingSlide = null;
  showPosition(flipped);
  animateSlide(slide);
  syncAnalysis();
  updateSession();
  updateClockDisplay();
  if (line.current.result) stopClocks();
  if (preview.open && botTurn()) compute(true);
  const previous = moves.querySelector("[aria-current]");
  if (previous) previous.removeAttribute("aria-current");
  const active = moves.querySelector('[data-node="' + line.node.id + '"]');
  if (active) {
    active.setAttribute("aria-current", "step");
    // Only scroll notation, even when the phone keyboard or browser bars resize.
    const row = active.getBoundingClientRect();
    const list = moves.getBoundingClientRect();
    if (row.top < list.top) moves.scrollTop += row.top - list.top;
    else if (row.bottom > list.bottom) moves.scrollTop += row.bottom - list.bottom;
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
  const turnNum = node.moveNumber;
  const white = node.parent.pos.side === "White";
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
      inline.append(moveButton(curr, needNum || curr.parent.pos.side === "White"));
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
  if (curr && line.root.pos.side === "Black") {
    frag.append(makeRow(curr.moveNumber, dots(), moveButton(curr)));
    if (line.root.children.length > 1) frag.append(renderVariations(line.root.children.slice(1)));
    curr = curr.children[0];
  }
  while (curr) {
    const turnNum = curr.moveNumber;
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

function moveOptions(from, to) {
  if (from === null) return [];
  const options = line.choices(from, to);
  if (options.length) return options;
  return line.legal.filter(move => move.from === from && move.castle && move.rookFrom === to);
}

function selectSquare(index) {
  selected = index;
  for (const tile of board.querySelectorAll('[aria-pressed="true"], .target, .capture, .suggested')) {
    tile.setAttribute("aria-pressed", "false");
    tile.classList.remove("target", "capture", "projected", "suggested");
  }
  if (index === null) return;
  board.querySelector('[data-index="' + index + '"]')?.setAttribute("aria-pressed", "true");
  const targets = new Set();
  for (const move of line.legal) {
    if (move.from !== index) continue;
    targets.add(move.to);
    if (move.castle) targets.add(move.rookFrom);
  }
  for (const square of targets) {
    const tile = board.querySelector('[data-index="' + square + '"]');
    if (!tile) continue;
    const options = moveOptions(index, square);
    tile.classList.add(options.some(m => m.capture) ? "capture" : "target");
    if (options.every(m => m.virtual)) tile.classList.add("projected");
  }
}

function commit(move, animate = true) {
  const mover = line.side;
  if (animate) {
    const fromTile = board.querySelector('[data-square="' + move.from + '"]');
    const rookTile = move.castle ? board.querySelector('[data-square="' + move.rookFrom + '"]') : null;
    pendingSlide = fromTile ? {
      from: move.from,
      to: move.to,
      piece: move.piece,
      fromRect: fromTile.getBoundingClientRect(),
      rookFrom: move.rookFrom,
      rookTo: move.rookTo,
      rookFromRect: rookTile?.getBoundingClientRect() || null
    } : null;
  } else {
    pendingSlide = null;
  }
  if (line.record(move.from, move.to, move.castle || move.promotion || "", move.captureAt)) {
    const cue = moveSound(move, mover);
    moveSounds.set(line.current, cue);
    playSound(cue);
    if (human && clockState) clockState.position = line.current;
    if (human && clockState && !line.current.result) {
      clockState[mover] += clockState.inc;
      clockState.lastTick = performance.now();
    }
    renderMoves();
    refreshLine();
    if (human && line.current.result) showGameResult(line.current.result.split(" · ")[1] || "Game over");
  } else {
    pendingSlide = null;
  }
}

function chooseMove(options, animate = true) {
  if (options.length === 1) return commit(options[0], animate);
  const container = document.querySelector("#choices");
  container.replaceChildren();
  const names = { Q: "Queen", R: "Rook", B: "Bishop", N: "Knight", W: "Wizard" };
  const shared = options.some(m => m.captureAt != null && !m.enPassant);
  document.querySelector("#choice-title").textContent = shared ? "Choose a piece to capture" :
    options[0].promotion ? "Promote pawn" : "Choose king move";
  for (const move of options) {
    const button = document.createElement("button");
    button.textContent = shared ? names[move.capture.toUpperCase()] + " on " + squareName(move.captureAt) :
      move.promotion ? names[move.promotion] :
      (move.castle ? "Castle" : "King move") + " · " + moveNotation(move, line.legal);
    button.onclick = () => {
      choice.close();
      commit(move, animate);
    };
    container.append(button);
  }
  choice.showModal();
}

function pick(index, animate = true) {
  if (!interactive()) return;
  cancelBot();
  updateSession();
  // Resolve castling onto the friendly rook's own square before reselection.
  const options = moveOptions(selected, index);
  if (options.length) return chooseMove(options, animate);
  selectSquare(index !== selected && line.legal.some(move => move.from === index) ? index : null);
}

// Board right-click annotations (square highlights & arrows) + left-click drag/tap.
board.oncontextmenu = event => event.preventDefault();
let drag = null;
let suppressClick = false;
board.onclick = event => {
  if (suppressClick && event.detail) return;
  clearAnnotations();
  const tile = event.target.closest("[data-index]");
  if (tile) pick(Number(tile.dataset.index), true);
};
board.onpointerdown = event => {
  if (event.button === 2) {
    const sqTile = event.target.closest("[data-square]");
    if (!sqTile) return;
    const from = Number(sqTile.dataset.square);
    arrowDrag = { from, to: from, color: annotationColor(event), id: event.pointerId };
    board.setPointerCapture(event.pointerId);
    return;
  }
  if (!event.isPrimary || event.button !== 0) return;
  clearAnnotations();
  suppressClick = false;
  const tile = event.target.closest(".movable");
  if (!tile) return;
  tile.setPointerCapture(event.pointerId);
  drag = { tile, id: event.pointerId, x: event.clientX, y: event.clientY };
};
board.onpointermove = event => {
  if (arrowDrag && arrowDrag.id === event.pointerId) {
    const over = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-square]");
    const nextTo = over ? Number(over.dataset.square) : null;
    if (nextTo !== arrowDrag.to) {
      arrowDrag.to = nextTo;
      renderArrows();
    }
    return;
  }
  if (!drag || drag.id !== event.pointerId) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!suppressClick) {
    if (Math.hypot(dx, dy) < (event.pointerType === "touch" ? 8 : 5)) return;
    suppressClick = true;
    cancelBot();
    selectSquare(Number(drag.tile.dataset.index));
    drag.tile.classList.add("dragging");
  }
  drag.tile.style.setProperty("--dx", dx + "px");
  drag.tile.style.setProperty("--dy", dy + "px");
};
board.onlostpointercapture = board.onpointercancel = board.onpointerup = event => {
  if (arrowDrag && arrowDrag.id === event.pointerId) {
    const currentDrag = arrowDrag;
    arrowDrag = null;
    if (event.type === "pointerup") {
      const over = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-square]");
      const to = over ? Number(over.dataset.square) : currentDrag.to;
      if (to !== null) {
        if (to === currentDrag.from) {
          const tile = board.querySelector('[data-square="' + to + '"]');
          if (boardMarks.get(to) === currentDrag.color) {
            boardMarks.delete(to);
            tile?.classList.remove("marked");
            tile?.style.removeProperty("--mark");
          } else {
            boardMarks.set(to, currentDrag.color);
            tile?.classList.add("marked");
            tile?.style.setProperty("--mark", (markColors[currentDrag.color] || markColors.orange).sq);
          }
        } else {
          const key = currentDrag.from + ":" + to;
          if (boardArrows.get(key)?.color === currentDrag.color) boardArrows.delete(key);
          else boardArrows.set(key, { from: currentDrag.from, to, color: currentDrag.color });
        }
      }
    }
    renderArrows();
    return;
  }
  if (!drag || drag.id !== event.pointerId) return;
  drag.tile.classList.remove("dragging");
  drag.tile.style.removeProperty("--dx");
  drag.tile.style.removeProperty("--dy");
  drag = null;
  if (!suppressClick) return;
  if (event.type !== "pointerup") return selectSquare(null);
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-index]");
  if (target && moveOptions(selected, Number(target.dataset.index)).length) pick(Number(target.dataset.index), false);
  else selectSquare(null);
};
// The board can resize independently of the window (especially during rotation).
new ResizeObserver(() => {
  if (preview.open && arrowFrame === null) paintArrows();
}).observe(board);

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
  const turnNum = node.moveNumber;
  moveMenuTitle.textContent = turnNum + (node.parent.pos.side === "White" ? ". " : "... ") + node.pos.notation;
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
  const previous = line.current;
  if (["first", "previous", "next", "last"].includes(step)) line.step(step);
  else line.goNode(step);
  const cue = moveSounds.get(line.current);
  if (cue && line.current !== previous) playSound(cue);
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
  if (event.key === "Escape" && !engineOptions.hidden && !settings.open && moveMenu.hidden) {
    event.preventDefault();
    expandEngineSettings(false);
    engineSettings.focus();
    return;
  }
  if (engineOptions.contains(event.target)) return;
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
const gamePrompts = {
  draw: ["Draw game?", "The bot will accept your offer and the game will end in a draw.", "Confirm draw"],
  resign: ["Resign game?", "The computer will win. You can still review the moves.", "Resign"],
  exit: ["Leave game?", "You’ll return to the dashboard. This game won’t be saved.", "Leave game"]
};

function showGameResult(reason) {
  document.querySelector("#result-title").textContent = line.current.result.split(" · ")[0];
  document.querySelector("#result-summary").textContent = reason + " · " + levelNames[activeMatch.level] + " bot";
  playAgain.hidden = false;
  playAgain.focus({ preventScroll: true });
  gameResult.showModal();
}

function askGameAction(action) {
  if (!liveGame() || gameConfirm.open) return;
  cancelBot();
  settings.open = false;
  closeMoveMenu();
  const [title, message, label] = gamePrompts[action];
  document.querySelector("#confirm-title").textContent = title;
  document.querySelector("#confirm-message").textContent = message;
  confirmAction.textContent = label;
  confirmAction.classList.toggle("danger", action !== "draw");
  gameConfirm.returnValue = "";
  gameConfirm.onclose = () => {
    if (!preview.open || !liveGame()) return;
    clockState.lastTick = performance.now();
    if (gameConfirm.returnValue !== "confirm") {
      updateSession();
      if (botTurn()) compute(true);
      return;
    }
    if (action === "exit") return preview.close();
    line.step("last");
    const finished = action === "draw" ? line.agreeDraw(true, true) :
      line.resign(human, { allowResignation: true });
    if (!finished) return;
    playSound("game_end");
    refreshLine();
    showGameResult(action === "draw" ? "Draw agreed" : "You resigned");
  };
  gameConfirm.showModal();
}

document.querySelector("#keep-playing").onclick = () => gameConfirm.close();
confirmAction.onclick = () => gameConfirm.close("confirm");
document.querySelector("#offer-draw").onclick = () => askGameAction("draw");
document.querySelector("#resign").onclick = () => askGameAction("resign");
playAgain.onclick = () => gameResult.showModal();
document.querySelector("#review-game").onclick = () => gameResult.close();
document.querySelector("#analyze-game").onclick = () => {
  if (!line) return;
  gameResult.close();
  cancelBot();
  stopClocks();
  clockState = null;
  activeMatch = null;
  human = null;
  playAgain.hidden = true;
  gameActions.hidden = true;
  document.querySelector('[data-formation="analysis"]').hidden = false;
  preview.classList.remove("bot-game");
  document.querySelector("#preview-title").textContent = "Analysis Board";
  document.title = "Analysis";
  renderMoves();
  refreshLine();
};
document.querySelector("#choose-bot").onclick = () => {
  gameResult.close();
  preview.close();
  setup.showModal();
};
document.querySelector("#rematch").onclick = () => {
  gameResult.close();
  openBoard(human);
};
preview.oncancel = event => {
  if (!liveGame()) return;
  event.preventDefault();
  askGameAction("exit");
};

for (const dialog of document.querySelectorAll("dialog[aria-labelledby]")) {
  const close = document.createElement("button");
  close.setAttribute("aria-label", "Close");
  close.innerHTML = '<svg><use href="#close"/></svg>';
  close.onclick = () => {
    if (dialog === preview && liveGame()) askGameAction("exit");
    else dialog.close();
  };
  dialog.querySelector(".row").append(close);
}
const formation = document.querySelector("#formation");
const firstMove = document.querySelector("#first-move");
const includeWizards = document.querySelector("#include-wizards");
const useFormation = document.querySelector("#use-formation");
const formations = {
  analysis: { first: "White", wizards: true },
  play: { first: "White", wizards: true }
};

function newPosition(mode) {
  const { first, wizards } = formations[mode];
  const side = first === "Random" ? (Math.random() < 0.5 ? "White" : "Black") : first;
  return initialPosition({ first: side, wizards });
}

for (const button of document.querySelectorAll("[data-formation]")) {
  button.onclick = () => {
    const mode = button.dataset.formation;
    if (human && mode === "analysis") return;
    settings.open = false;
    firstMove.value = formations[mode].first;
    includeWizards.checked = formations[mode].wizards;
    document.querySelector("#reset-warning").hidden = mode !== "analysis" || !line.root.children.length;
    useFormation.textContent = mode === "analysis" ? "Start new analysis" : "Apply";
    useFormation.onclick = () => {
      formations[mode] = { first: firstMove.value, wizards: includeWizards.checked };
      formation.close();
      if (mode === "analysis") {
        line = new AnalysisLine(newPosition(mode));
        moves.replaceChildren();
        refreshLine();
      }
    };
    formation.showModal();
  };
}

function openBoard(player = null) {
  human = player;
  line = new AnalysisLine(human ? activeMatch.position : newPosition("analysis"));
  moves.replaceChildren();
  playAgain.hidden = true;
  document.querySelector('[data-formation="analysis"]').hidden = !!human;
  flipped = player === "Black";
  preview.classList.toggle("bot-game", !!player);
  document.querySelector("#preview-title").textContent = human
    ? "Play vs Computer · " + levelNames[activeMatch.level]
    : "Analysis Board";
  settings.open = false;
  if (!preview.open) preview.showModal();
  document.title = human ? "Play" : "Analysis";
  if (human) {
    for (const clock of clocksEl.children) {
      clock.querySelector(".clock-player").textContent = clock.dataset.clock === human ? "You" : "Computer";
    }
    playSound("game_start");
    startClocks(activeMatch.time);
  }
  refreshLine();
}

function chosenSideBlack() {
  const picked = setup.querySelector('input[name="side"]:checked')?.value || "white";
  return picked === "random" ? Math.random() < 0.5 : picked === "black";
}

for (const button of document.querySelectorAll("[data-open]")) {
  button.onclick = () => {
    const target = button.dataset.open;
    if (target === "analysis") return openBoard();
    document.getElementById(target).showModal();
  };
}

document.querySelector("#bot-start").onclick = () => {
  cancelBot();
  const player = chosenSideBlack() ? "Black" : "White";
  // Keep the resolved start and clock independent of later edits in bot setup.
  activeMatch = {
    level: Number(setup.querySelector('input[name="level"]:checked')?.value || 2),
    time: selectedTc,
    position: newPosition("play")
  };
  setup.close();
  if (gameResult.open) gameResult.close();
  openBoard(player);
};
preview.onclose = () => {
  document.title = dashboardTitle;
  gameAudio.pause();
  drag = null;
  expandEngineSettings(false);
  stopAnalysis();
  closeMoveMenu();
  cancelBot();
  stopClocks();
  clockState = null;
  activeMatch = null;
  gameActions.hidden = true;
  playAgain.hidden = true;
  clearAnnotations();
  line = null;
  moves.replaceChildren();
  selected = null;
  human = null;
};
