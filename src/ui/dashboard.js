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
const reviewer = new GameReviewer();
let reviewData = null;
let reviewRunning = false;
let reviewSide = "White";
const enginePanel = document.querySelector("#analysis-engine");
const gameReviewEl = document.querySelector("#game-review");
const reviewProgressEl = document.querySelector("#review-progress");
const reviewProgressText = document.querySelector("#review-progress-text");
const reviewBarFill = document.querySelector("#review-bar-fill");
const reviewSummaryEl = document.querySelector("#review-summary");
const reviewMoveNote = document.querySelector("#review-move-note");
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
const settingsDialog = document.querySelector("#settings");
const boardThemesEl = document.querySelector("#board-themes");
const themePreviewEl = document.querySelector("#theme-preview");
const themeNameEl = document.querySelector("#theme-name");

const boardThemes = [
  { id: "infinitum", name: "Infinitum Blue", light: "#e7e3c8", dark: "#4277ad", zLight: "#dca958", zDark: "#8c0e0f" },
  { id: "green",     name: "Tournament Green", light: "#eeeed2", dark: "#769656", zLight: "#e0b04f", zDark: "#9c2f2f" },
  { id: "walnut",    name: "Walnut Wood", light: "#f0d9b5", dark: "#b58863", zLight: "#dfb055", zDark: "#8f2d24" },
  { id: "slate",     name: "Slate", light: "#b8c0cc", dark: "#4a5568", zLight: "#d9a64c", zDark: "#8c2429" },
  { id: "ice",       name: "Ocean Ice", light: "#dee3e6", dark: "#5a82a8", zLight: "#e0b254", zDark: "#8f2530" },
  { id: "emerald",   name: "Emerald", light: "#e6efe4", dark: "#3f7d58", zLight: "#dfb252", zDark: "#962929" },
  { id: "sandstone", name: "Sandstone", light: "#f3e6cf", dark: "#9e7350", zLight: "#dfa646", zDark: "#8c2320" },
  { id: "twilight",  name: "Twilight", light: "#e4e0ef", dark: "#6f5f96", zLight: "#dfb158", zDark: "#92283c" },
  { id: "graphite",  name: "Graphite", light: "#d4d6d9", dark: "#62676f", zLight: "#d8a64c", zDark: "#8a2525" },
  { id: "rosewood",  name: "Rosewood", light: "#f2dfd7", dark: "#9e5a56", zLight: "#e0b35c", zDark: "#781f24" }
];
const backgrounds = {
  standard: { name: "Standard", color: "#262421" },
  midnight: { name: "Midnight", color: "#0e1c32" },
  forest: { name: "Forest", color: "#122d26" },
  cocoa: { name: "Mocha", color: "#35251f" },
  dusk: { name: "Dusk", color: "#28223d" },
  steel: { name: "Steel", color: "#293444" }
};
const presets = [
  { name: "Classic", theme: "infinitum", background: "standard" },
  { name: "Grove", theme: "green", background: "forest" },
  { name: "Study", theme: "walnut", background: "cocoa" },
  { name: "Moonlight", theme: "twilight", background: "dusk" }
];
const defaultPrefs = {
  background: "standard",
  lastMove: false,
  resultAnimations: true,
  celebration: "gold",
  theme: "infinitum",
  showCoords: true,
  sound: true,
  moveMethod: "both",
  animations: true,
  animSpeed: "medium",
  autoQueen: false,
  confirmEnd: true,
  showLegal: true,
  premoves: true,
  whiteAlwaysBottom: false,
  castleMethod: "rook"
};
const animMultipliers = { slow: 1.45, medium: 1, fast: 0.6, natural: 1 };
const castleHints = {
  rook: "Short castle: King to h1. Very long castle (Kd1, Re1): King to c1. Mini long castle (Ke1, Rf1): King to d1.",
  king: "Castle by moving the King to its destination square (g1, d1, or e1)."
};

function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem("infinitum-settings") || "{}");
    const merged = { ...defaultPrefs };
    for (const key of Object.keys(defaultPrefs)) {
      if (typeof saved[key] === typeof defaultPrefs[key]) merged[key] = saved[key];
    }
    if (!Object.hasOwn(backgrounds, merged.background)) merged.background = "standard";
    if (!["none", "gold", "confetti"].includes(merged.celebration)) merged.celebration = "gold";
    if (!boardThemes.some(t => t.id === merged.theme)) merged.theme = defaultPrefs.theme;
    if (!["both", "click", "drag"].includes(merged.moveMethod)) merged.moveMethod = "both";
    if (!Object.hasOwn(animMultipliers, merged.animSpeed)) merged.animSpeed = "medium";
    if (!Object.hasOwn(castleHints, merged.castleMethod)) merged.castleMethod = "rook";
    return merged;
  } catch {
    return { ...defaultPrefs };
  }
}

let prefs = loadPrefs();

function savePrefs() {
  try { localStorage.setItem("infinitum-settings", JSON.stringify(prefs)); } catch {}
}

function applyBoardTheme(el, themeId) {
  const theme = boardThemes.find(t => t.id === themeId) || boardThemes[0];
  el.style.setProperty("--sq-light", theme.light);
  el.style.setProperty("--sq-dark", theme.dark);
  el.style.setProperty("--zone-light", theme.zLight);
  el.style.setProperty("--zone-dark", theme.zDark);
  return theme;
}

function applyPrefs() {
  applyBoardTheme(document.documentElement, prefs.theme);
  preview.style.setProperty("--board-bg", backgrounds[prefs.background].color);
  board.classList.toggle("no-coords", !prefs.showCoords);
  if (!prefs.premoves && premoveQueue.length) clearPremoves();
  if (preview.open && line) {
    showPosition(flipped);
    updateSession();
  }
}

// Reuse one player so fast navigation replaces the previous sound.
const gameAudio = new Audio();
gameAudio.volume = 0.7;
const moveEffects = new WeakMap();

function playSound(cue) {
  if (!prefs.sound) return;
  gameAudio.src = "assets/sounds/" + cue + ".wav";
  gameAudio.play().catch(() => {
    // Playback can be blocked by the browser or interrupted by a newer cue.
  });
}

function moveSound(move, mover) {
  const result = line.current.result;
  if (result?.includes("Checkmate") || result?.includes("King captured")) return "checkmate";
  if (result?.includes("Stalemate")) return "stalemate";
  if (result) return "game_end";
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

function canPremove() {
  return prefs.premoves && preview.open && liveGame() && line.cursor === line.last && botTurn();
}

function boardInteractive() {
  return interactive() || canPremove();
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
let resultTimer = null;
let premoveQueue = [];
let premoveTimer = null;
let premoveCancelFlash = new Set();
let premoveFlashTimer = null;
let choiceIsPremove = false;
const boardMarks = new Map();  // square index -> color name
const boardArrows = new Map(); // "from:to" -> { from, to, color }
let arrowDrag = null;

function clearPremoveTimer() {
  if (premoveTimer !== null) {
    clearTimeout(premoveTimer);
    premoveTimer = null;
  }
}

function clearPremoves(flashSquares = []) {
  clearPremoveTimer();
  if (choiceIsPremove && choice.open) {
    choiceIsPremove = false;
    choice.close();
  }
  const had = premoveQueue.length > 0;
  premoveQueue = [];
  if (premoveFlashTimer !== null) {
    clearTimeout(premoveFlashTimer);
    premoveFlashTimer = null;
  }
  premoveCancelFlash.clear();
  if (flashSquares.length) {
    for (const sq of flashSquares) premoveCancelFlash.add(sq);
    premoveFlashTimer = setTimeout(() => {
      premoveFlashTimer = null;
      premoveCancelFlash.clear();
      for (const tile of board.querySelectorAll(".premove-cancel")) {
        tile.classList.remove("premove-cancel");
      }
    }, 300);
  }
  return had;
}

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const botPaceRanges = { 1: [550, 900], 2: [750, 1200], 3: [950, 1450] };
const markColors = {
  orange: { sq: "rgba(235, 97, 80, 0.8)", arrow: "#ffaa00" },
  engine: { arrow: "#81b64c" },
  alternative: { arrow: "#7a756d" },
  green:  { sq: "rgba(172, 206, 89, 0.8)", arrow: "#75b936" },
  blue:   { sq: "rgba(82, 176, 220, 0.8)", arrow: "#52b0dc" },
  red:    { sq: "rgba(235, 97, 80, 0.8)", arrow: "#f85537" }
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

function buildArrowElements(bRect, from, to, colorName, opacity = 0.64) {
  const a = squareCenter(from, bRect);
  const b = squareCenter(to, bRect);
  if (!a || !b || from === to) return null;

  const ns = "http://www.w3.org/2000/svg";
  const g = document.createElementNS(ns, "g");
  const fill = (markColors[colorName] || markColors.orange).arrow;
  g.setAttribute("opacity", opacity);

  // Exact Chess.com SVG arrow proportions (2.75 / 6.5 / 4.5 / 4.5 on a 12.5-unit square).
  const size = a.size;
  const halfShaft = size * 0.11;
  const halfHead = size * 0.26;
  const headL = size * 0.36;

  const fx = from % 10, fy = Math.floor(from / 10);
  const tx = to % 10, ty = Math.floor(to / 10);
  const isKnight = (Math.abs(fx - tx) === 1 && Math.abs(fy - ty) === 2) ||
                   (Math.abs(fx - tx) === 2 && Math.abs(fy - ty) === 1);

  const shape = document.createElementNS(ns, "polygon");
  shape.setAttribute("fill", fill);
  let pts;

  if (isKnight) {
    const cornerX = Math.abs(fx - tx) === 2 ? b.x : a.x;
    const cornerY = Math.abs(fx - tx) === 2 ? a.y : b.y;
    const d1x = cornerX - a.x, d1y = cornerY - a.y;
    const len1 = Math.hypot(d1x, d1y) || 1;
    const u1x = d1x / len1, u1y = d1y / len1;
    const n1x = -u1y, n1y = u1x;

    const d2x = b.x - cornerX, d2y = b.y - cornerY;
    const len2 = Math.hypot(d2x, d2y) || 1;
    const u2x = d2x / len2, u2y = d2y / len2;
    const n2x = -u2y, n2y = u2x;

    const startDist = Math.min(size * 0.36, len1 * 0.36);
    const sx = a.x + u1x * startDist, sy = a.y + u1y * startDist;
    const baseX = b.x - u2x * headL, baseY = b.y - u2y * headL;
    const mx = n1x + n2x, my = n1y + n2y;

    pts = [
      `${sx + n1x * halfShaft},${sy + n1y * halfShaft}`,
      `${cornerX + mx * halfShaft},${cornerY + my * halfShaft}`,
      `${baseX + n2x * halfShaft},${baseY + n2y * halfShaft}`,
      `${baseX + n2x * halfHead},${baseY + n2y * halfHead}`,
      `${b.x},${b.y}`,
      `${baseX - n2x * halfHead},${baseY - n2y * halfHead}`,
      `${baseX - n2x * halfShaft},${baseY - n2y * halfShaft}`,
      `${cornerX - mx * halfShaft},${cornerY - my * halfShaft}`,
      `${sx - n1x * halfShaft},${sy - n1y * halfShaft}`
    ];
  } else {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const nx = -uy, ny = ux;

    const startDist = Math.min(size * 0.36, Math.max(0, len - headL) * 0.56);
    const sx = a.x + ux * startDist, sy = a.y + uy * startDist;
    const baseX = b.x - ux * headL, baseY = b.y - uy * headL;

    pts = [
      `${sx + nx * halfShaft},${sy + ny * halfShaft}`,
      `${baseX + nx * halfShaft},${baseY + ny * halfShaft}`,
      `${baseX + nx * halfHead},${baseY + ny * halfHead}`,
      `${b.x},${b.y}`,
      `${baseX - nx * halfHead},${baseY - ny * halfHead}`,
      `${baseX - nx * halfShaft},${baseY - ny * halfShaft}`,
      `${sx - nx * halfShaft},${sy - ny * halfShaft}`
    ];
  }

  shape.setAttribute("points", pts.join(" "));
  g.append(shape);
  return g;
}

// A board update and several engine replies can arrive in one frame.
let arrowFrame = null;
let shownBadgeKey = "";
function renderArrows() {
  if (arrowFrame === null) arrowFrame = requestAnimationFrame(paintArrows);
}

function castleTarget(move, method = prefs.castleMethod) {
  if (!move.castle || method !== "rook") return move.to;
  return move.castle === "Q3" ? move.from - 2 : move.rookFrom;
}

function paintArrows() {
  arrowFrame = null;
  if (!preview.open) return;
  const activeReview = !human && reviewData && line?.node ? reviewData.byNode.get(line.node.id) : null;
  const badgeSq = activeReview && line.current.to != null ? line.current.to : null;
  if (badgeSq === null) shownBadgeKey = "";
  if (!engineLines.length && !boardArrows.size && !arrowDrag && badgeSq === null) {
    arrowLayer.replaceChildren();
    return;
  }
  const bRect = board.getBoundingClientRect();
  if (!bRect.width || !bRect.height) return;
  const frag = document.createDocumentFragment();
  // Paint the strongest suggestion last, below the player's annotations.
  for (let i = engineLines.length - 1; i >= 0; --i) {
    const move = engineLines[i].move;
    const target = castleTarget(move);
    const el = i === 0 ? buildArrowElements(bRect, move.from, target, "engine", 0.72)
      : buildArrowElements(bRect, move.from, target, "alternative", 0.48);
    if (el) frag.append(el);
  }
  const dragKey = arrowDrag && arrowDrag.to !== null && arrowDrag.to !== arrowDrag.from
    ? arrowDrag.from + ":" + arrowDrag.to : null;
  for (const [key, arrow] of boardArrows) {
    if (key === dragKey) continue;
    const el = buildArrowElements(bRect, arrow.from, arrow.to, arrow.color, 0.64);
    if (el) frag.append(el);
  }
  if (dragKey) {
    const el = buildArrowElements(bRect, arrowDrag.from, arrowDrag.to, arrowDrag.color, 0.64);
    if (el) frag.append(el);
  }
  if (badgeSq !== null) {
    const pos = squareCenter(badgeSq, bRect);
    if (pos) {
      const ns = "http://www.w3.org/2000/svg";
      const badgeSize = Math.max(18, Math.min(30, pos.size * 0.4));
      const bx = Math.min(bRect.width - badgeSize - 1, pos.x + pos.size * 0.5 - badgeSize * 0.76);
      const by = Math.max(1, pos.y - pos.size * 0.5 - badgeSize * 0.24);
      const badgeKey = line.node.id + ":" + activeReview.tag;
      const enter = badgeKey !== shownBadgeKey;
      shownBadgeKey = badgeKey;
      const img = document.createElementNS(ns, "image");
      img.setAttribute("class", enter ? "board-review-badge board-review-badge-enter" : "board-review-badge");
      img.setAttribute("href", "assets/icons/classifications/" + activeReview.tag + ".svg");
      img.setAttribute("x", bx);
      img.setAttribute("y", by);
      img.setAttribute("width", badgeSize);
      img.setAttribute("height", badgeSize);
      frag.append(img);
    }
  }
  arrowLayer.setAttribute("viewBox", `0 0 ${bRect.width} ${bRect.height}`);
  arrowLayer.replaceChildren(frag);
}

function animateSlide({ move, reverse, drop, premove }, surface = board, options = prefs) {
  if (!options.animations || reducedMotion.matches) return;
  const paths = [[move.from, move.to, drop]];
  if (move.castle) paths.push([move.rookFrom, move.rookTo]);

  // Measure both castling paths before writing any animation styles.
  const slides = paths.map(([a, b, offset]) => {
    const from = surface.querySelector('[data-square="' + (reverse ? b : a) + '"]');
    const tile = surface.querySelector('[data-square="' + (reverse ? a : b) + '"]');
    const start = from.getBoundingClientRect();
    const end = tile.getBoundingClientRect();
    const dx = start.left - end.left + (offset?.x ?? 0);
    const dy = start.top - end.top + (offset?.y ?? 0);
    return { tile, dx, dy, distance: Math.hypot(dx, dy) / end.width };
  });
  const distance = Math.max(...slides.map(s => s.distance));
  const speed = animMultipliers[options.animSpeed];
  const glide = options.animSpeed === "natural" ? Math.min(420, 120 + 42 * distance)
    : Math.min(320, 155 + 48 * Math.sqrt(distance));
  const duration = Math.round((premove ? 90 : glide) * speed);
  for (const { tile, dx, dy, distance } of slides) {
    if (!distance) continue;
    tile.style.setProperty("--sx", dx + "px");
    tile.style.setProperty("--sy", dy + "px");
    tile.style.setProperty("--sd", Math.round((drop && !move.castle ? (premove ? 75 : 100) : duration) * (drop && !move.castle ? speed : 1)) + "ms");
    tile.classList.add("sliding");
    tile.onanimationend = tile.onanimationcancel = () => {
      tile.onanimationend = tile.onanimationcancel = null;
      tile.classList.remove("sliding");
      tile.style.removeProperty("--sx");
      tile.style.removeProperty("--sy");
      tile.style.removeProperty("--sd");
    };
  }
}

function renderTile(x, y, { position, options, cells = position.cells, movable, premoveSquares, premoveNext, practice, revealFrom }) {
  const index = y * 10 + x;
  const piece = cells[index];
  const editable = movable && boardInteractive() && piece !== "#";
  const choices = practice?.targets.get(index);
  const target = choices?.[0];
  const selectablePawn = practice?.pawns && piece === "P";
  const selectable = selectablePawn || revealFrom === index || practice?.inspect === index || practice?.sources?.has(index);
  const tile = document.createElement(editable || target || selectable ? "button" : "i");

  if (piece === "#") return tile;

  const square = squareName(index);
  tile.className = (x + y) % 2 ? "light-square" : "dark-square";
  tile.dataset.square = index;
  if (referenceBoard.zones.has(square)) tile.classList.add("zone");
  if (piece !== ".") tile.dataset.piece = piece;
  if (options.lastMove && (index === position.from || index === position.to)) {
    tile.classList.add("last-move");
  }
  if (practice) {
    if (practice.from === index) tile.classList.add("selected");
    if (selectablePawn) {
      tile.setAttribute("aria-label", "White pawn on " + square);
      tile.setAttribute("aria-pressed", practice.from === index);
    }
    if (target) {
      tile.classList.add(target.capture ? "capture" : "target");
      if (target.virtual) tile.classList.add("projected");
      tile.setAttribute("aria-label", (target.virtual ? "Infinitum " : "") +
        (target.capture ? "Capture on " : "Move to ") + square);
      const castle = choices.find(move => move.castle);
      if (castle) {
        tile.classList.add("castle-target");
        if (choices.length === 1) tile.classList.remove("target");
        tile.setAttribute("aria-label", square + (choices.length > 1 ? ", King move or castle" : ", castle") +
          " with King on " + squareName(castle.to) + " and Rook on " + squareName(castle.rookTo));
      }
    }
  }
  if (!movable) return tile;
  if (boardMarks.has(index)) {
    tile.classList.add("marked");
    tile.style.setProperty("--mark", (markColors[boardMarks.get(index)] || markColors.orange).sq);
  }
  if (premoveSquares.has(index)) tile.classList.add("premove-queued");
  if (premoveNext && (index === premoveNext.from || index === premoveNext.to)) tile.classList.add("premove-next");
  if (premoveCancelFlash.has(index)) tile.classList.add("premove-cancel");
  if (editable) {
    tile.dataset.index = index;
    if (movable.has(index)) tile.classList.add("movable");
    tile.setAttribute("aria-label", square + (piece === "." ? "" : " " + piece));
    tile.setAttribute("aria-pressed", selected === index);
  }
  return tile;
}

function showPosition(black) {
  if (dragFrame !== null) {
    cancelAnimationFrame(dragFrame);
    dragFrame = null;
  }
  clearDragHover();
  board.classList.remove("is-dragging");
  drag = null;
  arrowDrag = null;
  const showVirtual = canPremove() && premoveQueue.length > 0;
  const vpos = showVirtual ? premoveBoard(line.current, premoveQueue, human) : line.current;
  const displayCells = vpos.cells;
  const movable = new Set();
  if (interactive()) {
    for (const move of line.legal) movable.add(move.from);
  } else if (canPremove()) {
    for (let i = 0; i < 100; ++i) {
      const ch = displayCells[i];
      if (ch !== "." && ch !== "#" && pieceColor(ch) === human) movable.add(i);
    }
  }
  const premoveSquares = new Set();
  if (showVirtual) {
    for (const item of premoveQueue) {
      premoveSquares.add(item.from);
      premoveSquares.add(item.to);
    }
  }
  const premoveNext = showVirtual ? premoveQueue[0] : null;
  flipped = black;
  evaluation.classList.toggle("flipped", black);
  if (human) {
    const bottom = black ? "Black" : "White";
    for (const clock of clocksEl.children) {
      clock.classList.toggle("bottom", clock.dataset.clock === bottom);
    }
  }
  renderGrid(board, black, {
    position: line.current, options: prefs, cells: displayCells, movable, premoveSquares, premoveNext
  });
  board.setAttribute("role", boardInteractive() ? "group" : "img");
  board.setAttribute("aria-label", "Chess Infinitum position, " + (black ? "Black" : "White") + " at bottom");
  if (selected !== null) selectSquare(selected);
  renderArrows();
}

function renderGrid(surface, black, view) {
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
      tiles.append(renderTile(x, y, view));
    }
  }
  label("");
  for (const file of black ? "jihgfedcba" : "abcdefghij") label(file);

  surface.replaceChildren(tiles);
}

function updateSession() {
  const premoveLabel = canPremove() && premoveQueue.length
    ? " · " + premoveQueue.length + (premoveQueue.length === 1 ? " premove" : " premoves")
    : "";
  turn.textContent = line.current.result ||
    (!line.legal.length ? "No moves" : botTurn() ? "Bot thinking…" + premoveLabel :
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
        if (!preview.open || !botTurn()) return;
        // A bot reply replaces every tile. Reconnect the pointer only to a legal source.
        const held = drag;
        commit(move, true);
        if (held && interactive() && !premoveQueue.length) {
          const from = Number(held.tile.dataset.index);
          const tile = board.querySelector('.movable[data-index="' + from + '"]');
          if (tile) {
            beginDrag(tile, held.id, held.x, held.y);
            drag.curX = held.curX;
            drag.curY = held.curY;
            if (suppressClick) activateDrag();
          }
        }
      }, wait);
    } else {
      selectSquare(move.from);
      const target = castleTarget(move);
      board.querySelector('[data-index="' + target + '"]')?.classList.add("suggested");
      turn.textContent = moveNotation(move, line.legal);
    }
  }, play ? activeMatch.level : 3, { hint: !play, budgetMs: play ? targetDelay : 1000 });
}
suggest.onclick = () => compute(false);

function barScoreLabel(text, rawScore) {
  if (!text) return "";
  if (rawScore === null) return text === "½–½" ? "½-½" : text.replace("–", "-");
  const abs = Math.abs(rawScore);
  if (abs > 29000) return "M" + Math.ceil((30000 - abs) / 2);
  if (abs >= 1000) return String(Math.round(abs / 100));
  return (abs / 100).toFixed(1);
}

function showEvaluation(text, balance, rawScore = null) {
  scoreEl.textContent = text;
  if (!text) {
    delete scoreEl.dataset.lead;
    delete evaluation.dataset.score;
    delete evaluation.dataset.advantage;
  } else {
    scoreEl.dataset.lead = balance > 0.03 ? "white" : balance < -0.03 ? "black" : "even";
    evaluation.dataset.score = barScoreLabel(text, rawScore);
    evaluation.dataset.advantage = balance < 0 ? "black" : "white";
  }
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

function clearGameReview() {
  reviewer.cancel();
  reviewRunning = false;
  reviewData = null;
  reviewSide = "White";
  if (gameReviewEl) {
    gameReviewEl.hidden = true;
    reviewProgressEl.hidden = true;
    reviewSummaryEl.hidden = true;
    reviewMoveNote.hidden = true;
    reviewBarFill.style.width = "0%";
  }
  if (preview.open) renderArrows();
}

function syncReviewUI() {
  if (!gameReviewEl) return;
  const visible = !human && preview.open && (reviewRunning || !!reviewData);
  gameReviewEl.hidden = !visible;
  if (!visible) return;
  reviewProgressEl.hidden = !reviewRunning;
  reviewSummaryEl.hidden = !reviewData;
  if (reviewData) {
    const side = reviewData.summary[reviewSide] || reviewData.summary.White;
    const depthBadge = document.querySelector("#review-depth");
    if (depthBadge) depthBadge.textContent = reviewData.depthRange ? "Depth " + reviewData.depthRange : "";
    const accIcon = document.querySelector("#review-acc-icon");
    const accLabel = document.querySelector("#review-acc-label");
    const accUser = document.querySelector("#acc-user");
    if (accIcon) accIcon.src = reviewSide === "Black" ? "assets/pieces/bK.svg" : "assets/pieces/wK.svg";
    if (accLabel) accLabel.textContent = "Your Accuracy · " + reviewSide;
    if (accUser) {
      accUser.textContent = side.accuracy !== null ? side.accuracy.toFixed(1) + "%" : "—";
      accUser.classList.toggle("acc-pill-white", reviewSide !== "Black");
      accUser.classList.toggle("acc-pill-black", reviewSide === "Black");
    }
    const setCount = (id, val) => {
      const el = document.querySelector("#" + id);
      if (el) el.textContent = val;
      el?.closest(".rc-cell")?.classList.toggle("empty", val === 0);
    };
    setCount("rc-brilliant", side.brilliant || 0);
    setCount("rc-great", side.great || 0);
    setCount("rc-best", side.best || 0);
    setCount("rc-good", (side.excellent || 0) + (side.good || 0));
    setCount("rc-inacc", side.inaccuracy || 0);
    setCount("rc-mistake", side.mistake || 0);
    setCount("rc-miss", side.miss || 0);
    setCount("rc-blunder", side.blunder || 0);
    const info = reviewData.byNode.get(line.node.id);
    if (info) {
      const labels = {
        brilliant: "Brilliant",
        great: "Great move",
        best: "Best move",
        excellent: "Excellent",
        good: "Good move",
        forced: "Forced move",
        inaccuracy: "Inaccuracy",
        mistake: "Mistake",
        miss: "Miss",
        blunder: "Blunder"
      };
      const detail = info.onlyMove ? "Only legal move"
        : info.bestNotation ? "Best was " + info.bestNotation
        : "";
      reviewMoveNote.dataset.tag = info.tag;
      const noteIcon = document.querySelector("#review-note-icon");
      const noteText = document.querySelector("#review-note-text");
      if (noteIcon) noteIcon.src = "assets/icons/classifications/" + info.tag + ".svg";
      if (noteText) noteText.textContent = detail ? labels[info.tag] + " · " + detail : labels[info.tag];
      reviewMoveNote.hidden = false;
    } else {
      delete reviewMoveNote.dataset.tag;
      reviewMoveNote.hidden = true;
    }
    renderArrows();
  }
}

function startGameReview() {
  if (human || !preview.open || !line?.root?.children?.length) return;
  reviewer.cancel();
  reviewData = null;
  reviewRunning = true;
  reviewProgressText.textContent = "Analyzing game…";
  reviewBarFill.style.width = "4%";
  syncReviewUI();
  const targetLine = line;
  reviewer.run(targetLine, (done, total) => {
    if (line !== targetLine || !reviewRunning) return;
    reviewProgressText.textContent = "Analyzing move " + done + " of " + total + "…";
    reviewBarFill.style.width = Math.round((done / total) * 100) + "%";
  }, result => {
    if (line !== targetLine) return;
    reviewRunning = false;
    reviewData = result;
    if (result) renderMoves();
    syncReviewUI();
    const active = moves.querySelector('[data-node="' + line.node.id + '"]');
    if (active) active.setAttribute("aria-current", "step");
  });
}

document.querySelector("#cancel-review").onclick = () => {
  reviewer.cancel();
  reviewRunning = false;
  syncReviewUI();
};

const engineSettings = document.querySelector("#engine-settings");
const engineOptions = document.querySelector("#engine-options");
const searchTime = document.querySelector("#search-time");
const lineCount = document.querySelector("#multi-lines");
const threadCount = document.querySelector("#threads");
const maxThreads = Math.min(4, navigator.hardwareConcurrency || 1);
threadCount.max = maxThreads;
threadCount.value = Math.min(maxThreads, Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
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
    showEvaluation(scoreLabel(score), Math.tanh(score / 500), score);
    variationEl.textContent = variationEl.title = engineLines.map(pv =>
      (options.lines > 1 ? scoreLabel(pv.score) + "  " : "") + pv.continuation.join(" ")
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

function schedulePremove() {
  clearPremoveTimer();
  premoveTimer = setTimeout(() => {
    premoveTimer = null;
    if (!preview.open || !liveGame() || line.side !== human || line.cursor !== line.last || !premoveQueue.length) {
      return;
    }
    const next = premoveQueue.shift();
    const legalMove = resolvePremove(line.legal, next);
    if (legalMove) {
      commit(legalMove, true, null, true);
    } else {
      // Stop the entire premove chain whenever the next queued move is illegal (check, captured piece, etc.).
      clearPremoves([next.from, next.to]);
      selected = null;
      showPosition(flipped);
      updateSession();
    }
  }, 35);
}

function refreshLine(slide = null) {
  cancelBot();
  clearPremoveTimer();
  if (choiceIsPremove && choice.open) {
    choiceIsPremove = false;
    choice.close();
  }
  if (!human || !liveGame() || line.cursor !== line.last || line.current.result) {
    clearPremoves();
  }
  clearAnnotations();
  selected = null;
  showPosition(flipped);
  if (slide) animateSlide(slide);
  syncAnalysis();
  syncReviewUI();
  updateSession();
  updateClockDisplay();
  if (line.current.result) stopClocks();
  if (preview.open && botTurn()) compute(true);
  else if (preview.open && liveGame() && line.side === human && line.cursor === line.last && premoveQueue.length) {
    schedulePremove();
  }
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
  const review = reviewData?.byNode.get(node.id);
  if (review) button.dataset.review = review.tag;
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
  const rookCastle = line.legal.filter(move => move.from === from && move.castle && move.rookFrom === to);
  if (prefs.castleMethod === "rook") {
    if (to === from - 3 && rookCastle.length) return rookCastle.filter(move => move.castle === "Q2");
    if (to === from - 2 && line.legal.some(move => move.from === from && move.castle === "Q3")) {
      return line.legal.filter(move => move.from === from && move.castle === "Q3");
    }
    if (rookCastle.length) return rookCastle;
    return options.filter(move => !move.castle);
  }
  if (prefs.castleMethod === "king") return options;
  if (options.length) return options;
  return rookCastle;
}

function filteredPremoveOptions(from, to) {
  const all = premoveMoves(line.current, from, premoveQueue, human);
  const direct = all.filter(m => m.to === to);
  const rookCastle = all.filter(m => m.castle && m.rookFrom === to);
  if (prefs.castleMethod === "rook") {
    if (to === from - 3 && rookCastle.length) return rookCastle.filter(m => m.castle === "Q2");
    if (to === from - 2 && all.some(m => m.castle === "Q3")) return all.filter(m => m.castle === "Q3");
    if (rookCastle.length) return rookCastle;
    return direct.filter(m => !m.castle);
  }
  if (prefs.castleMethod === "king") return direct;
  return direct.length ? direct : rookCastle;
}

function selectSquare(index) {
  selected = index;
  for (const tile of board.querySelectorAll('[aria-pressed="true"], .target, .capture, .suggested, .premove-target')) {
    tile.setAttribute("aria-pressed", "false");
    tile.classList.remove("target", "capture", "projected", "suggested", "premove-target");
  }
  if (index === null) return;
  board.querySelector('[data-index="' + index + '"]')?.setAttribute("aria-pressed", "true");
  if (!prefs.showLegal) return;
  if (canPremove()) {
    const candidates = premoveMoves(line.current, index, premoveQueue, human);
    const targets = new Set();
    for (const move of candidates) {
      if (prefs.castleMethod === "rook" && move.castle) {
        targets.add(move.castle === "Q3" ? move.from - 2 : move.rookFrom);
      } else {
        targets.add(move.to);
        if (move.castle && prefs.castleMethod !== "king") targets.add(move.rookFrom);
      }
    }
    for (const square of targets) {
      board.querySelector('[data-index="' + square + '"]')?.classList.add("premove-target");
    }
    return;
  }
  const targets = new Set();
  for (const move of line.legal) {
    if (move.from !== index) continue;
    targets.add(move.to);
    if (move.castle) targets.add(move.rookFrom);
    if (move.castle === "Q3") targets.add(move.from - 2);
  }
  for (const square of targets) {
    const tile = board.querySelector('[data-index="' + square + '"]');
    if (!tile) continue;
    const options = moveOptions(index, square);
    if (!options.length) continue;
    tile.classList.add(options.some(m => m.capture) ? "capture" : "target");
    if (options.every(m => m.virtual)) tile.classList.add("projected");
  }
}

function commit(move, animate = true, drop = null, premove = false) {
  const mover = line.side;
  if (line.record(move.from, move.to, move.castle || move.promotion || "", move.captureAt)) {
    const cue = moveSound(move, mover);
    moveEffects.set(line.current, { move, cue });
    playSound(cue);
    if (human && clockState) clockState.position = line.current;
    if (human && clockState && !line.current.result) {
      clockState[mover] += clockState.inc;
      clockState.lastTick = performance.now();
    }
    renderMoves();
    refreshLine(animate ? { move, drop, premove } : null);
    if (human && line.current.result) showGameResult(line.current.result.split(" · ")[1] || "Game over", 1000);
  }
}

function syncPremoveView(move = null, drop = null) {
  const showVirtual = canPremove() && premoveQueue.length > 0;
  const vpos = showVirtual ? premoveBoard(line.current, premoveQueue, human) : line.current;
  const displayCells = vpos.cells;
  const premoveSquares = new Set();
  if (showVirtual) {
    for (const item of premoveQueue) {
      premoveSquares.add(item.from);
      premoveSquares.add(item.to);
    }
  }
  const premoveNext = showVirtual ? premoveQueue[0] : null;
  for (const tile of board.querySelectorAll("[data-square]")) {
    const idx = Number(tile.dataset.square);
    const ch = displayCells[idx];
    if (ch === ".") delete tile.dataset.piece;
    else tile.dataset.piece = ch;
    tile.classList.toggle("movable", canPremove() && ch !== "." && pieceColor(ch) === human);
    tile.classList.toggle("premove-queued", premoveSquares.has(idx));
    tile.classList.toggle("premove-next", !!premoveNext && (idx === premoveNext.from || idx === premoveNext.to));
    tile.classList.remove("premove-target", "drag-over");
    tile.setAttribute("aria-pressed", "false");
    tile.setAttribute("aria-label", squareName(idx) + (ch === "." ? "" : " " + ch));
  }
  if (move) animateSlide({ move, drop, premove: true });
}

function queuePremove(move, drop = null) {
  if (!canPremove()) return;
  premoveQueue.push({
    from: move.from,
    to: move.to,
    choice: move.castle || move.promotion || ""
  });
  selected = null;
  syncPremoveView(move, drop);
  updateSession();
}

function buildCastleStrip(move, isWhite) {
  const rankY = isWhite ? 9 : 0;
  const base = rankY * 10;
  const isKingside = move.castle ? move.castle[0] === "K" : (move.to % 10) > 5;
  const cols = isKingside ? [5, 6, 7] : [2, 3, 4, 5];
  if (preview.open && flipped) cols.reverse();

  const kingChar = isWhite ? "K" : "k";
  const rookChar = isWhite ? "R" : "r";
  const strip = document.createElement("div");
  strip.className = "choice-strip";
  strip.style.setProperty("--cols", cols.length);

  for (const x of cols) {
    const sq = base + x;
    const cell = document.createElement("span");
    cell.className = ((x + rankY) % 2 ? "light-square" : "dark-square") + " choice-sq";
    if (sq === move.to) {
      cell.dataset.piece = kingChar;
      cell.classList.add("choice-land");
    } else if (move.castle && sq === move.rookTo) {
      cell.dataset.piece = rookChar;
      cell.classList.add("choice-land");
    } else if (!move.castle && sq === base + (isKingside ? 7 : 2)) {
      cell.dataset.piece = rookChar;
    }
    const coord = document.createElement("i");
    coord.textContent = "abcdefghij"[x];
    cell.append(coord);
    strip.append(cell);
  }
  return strip;
}

function chooseMove(options, drop, isPremove = false, altKey = false) {
  if (options.length === 1) return isPremove ? queuePremove(options[0], drop) : commit(options[0], true, drop);
  if (options[0].promotion && prefs.autoQueen && !altKey) {
    const queen = options.find(m => m.promotion === "Q") || options[0];
    return isPremove ? queuePremove(queen, drop) : commit(queen, true, drop);
  }
  choiceIsPremove = isPremove;
  showMoveChoices(options, move => isPremove ? queuePremove(move) : commit(move));
}

function showMoveChoices(options, selectMove) {
  const container = document.querySelector("#choices");
  container.replaceChildren();
  const isPromo = Boolean(options[0].promotion);
  const isWhite = (options[0].piece || "K") === (options[0].piece || "K").toUpperCase();
  const names = { Q: "Queen", R: "Rook", B: "Bishop", N: "Knight" };
  container.className = isPromo ? "choices-promo" : "choices-castle";
  document.querySelector("#choice-title").textContent = isPromo ? "Promote pawn" :
    options.every(m => m.castle) ? "Choose long castle" : "Choose king move";

  for (const move of options) {
    const button = document.createElement("button");
    button.className = isPromo ? "promo-card" : "castle-card";
    if (isPromo) {
      const tile = document.createElement("span");
      tile.className = "light-square promo-sq";
      tile.dataset.piece = isWhite ? move.promotion : move.promotion.toLowerCase();
      const label = document.createElement("span");
      label.className = "choice-label";
      label.textContent = names[move.promotion];
      button.append(tile, label);
      button.setAttribute("aria-label", "Promote to " + names[move.promotion]);
    } else {
      const strip = buildCastleStrip(move, isWhite);
      const caption = document.createElement("span");
      caption.className = "choice-caption";
      const main = document.createElement("strong");
      const sub = document.createElement("span");
      main.textContent = moveNotation(move);
      sub.textContent = move.castle ? squareName(move.to) + " · " + squareName(move.rookTo) : "King only";
      caption.append(main, sub);
      button.append(strip, caption);
      button.setAttribute("aria-label", move.castle
        ? "Castle " + main.textContent + ", King to " + squareName(move.to) + ", Rook to " + squareName(move.rookTo)
        : "King move to " + squareName(move.to));
    }
    button.onclick = () => {
      choiceIsPremove = false;
      choice.close();
      selectMove(move);
    };
    container.append(button);
  }
  choice.onclose = () => {
    choiceIsPremove = false;
    container.replaceChildren();
  };
  choice.showModal();
}

function pick(index, drop = null, altKey = false) {
  if (canPremove()) {
    const options = filteredPremoveOptions(selected, index);
    if (options.length) return chooseMove(options, drop, true, altKey);
    const vpos = premoveQueue.length ? premoveBoard(line.current, premoveQueue, human) : line.current;
    const ch = vpos.cells[index];
    selectSquare(index !== selected && ch !== "." && ch !== "#" && pieceColor(ch) === human ? index : null);
    return;
  }
  if (!interactive()) return;
  clearPremoves();
  cancelBot();
  updateSession();
  // Resolve castling onto the friendly rook's own square before reselection.
  const options = moveOptions(selected, index);
  if (options.length) return chooseMove(options, drop, false, altKey);
  selectSquare(index !== selected && line.legal.some(move => move.from === index) ? index : null);
}

// Board right-click annotations (square highlights & arrows) + smooth rAF drag/tap.
board.oncontextmenu = event => event.preventDefault();
let drag = null;
let dragFrame = null;
let dragHoverTile = null;
let suppressClick = false;

function clearDragHover() {
  if (dragHoverTile) {
    dragHoverTile.classList.remove("drag-over");
    dragHoverTile = null;
  }
}

function dragSquareAt(x, y) {
  if (!drag) return -1;
  const c = Math.floor((x - drag.gridLeft) / drag.w);
  const r = Math.floor((y - drag.gridTop) / drag.h);
  if (c < 0 || c > 9 || r < 0 || r > 9) return -1;
  const col = flipped ? 9 - c : c;
  const row = flipped ? 9 - r : r;
  const idx = row * 10 + col;
  return diagram[idx] === "#" ? -1 : idx;
}

function paintDrag() {
  dragFrame = null;
  if (!drag || !suppressClick) return;
  const dx = drag.curX - drag.cx;
  const dy = drag.curY - drag.cy;
  drag.tile.style.setProperty("--dx", dx + "px");
  drag.tile.style.setProperty("--dy", dy + "px");
  const overIdx = dragSquareAt(drag.curX, drag.curY);
  const over = overIdx >= 0 ? drag.tiles[overIdx] : null;
  if (over !== dragHoverTile) {
    clearDragHover();
    if (over && over !== drag.tile) {
      over.classList.add("drag-over");
      dragHoverTile = over;
    }
  }
}

board.onclick = event => {
  if (suppressClick && event.detail) return;
  clearAnnotations();
  if (prefs.moveMethod === "drag") return;
  const tile = event.target.closest("[data-index]");
  if (tile) pick(Number(tile.dataset.index), null, event.altKey);
};
board.onpointerdown = event => {
  if (event.button === 2) {
    if (premoveQueue.length) {
      clearPremoves();
      selected = null;
      syncPremoveView();
      updateSession();
      return;
    }
    if (selected !== null) selectSquare(null);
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
  if (prefs.moveMethod === "click") return;
  const tile = event.target.closest(".movable");
  if (!tile) return;
  beginDrag(tile, event.pointerId, event.clientX, event.clientY);
};

function beginDrag(tile, id, x, y) {
  const rect = tile.getBoundingClientRect();
  const idx = Number(tile.dataset.index);
  const c = flipped ? 9 - (idx % 10) : (idx % 10);
  const r = flipped ? 9 - Math.floor(idx / 10) : Math.floor(idx / 10);
  const tiles = new Array(100);
  for (const el of board.querySelectorAll("[data-index]")) tiles[Number(el.dataset.index)] = el;
  tile.setPointerCapture(id);
  drag = {
    tile,
    tiles,
    id, x, y,
    cx: rect.left + rect.width / 2,
    cy: rect.top + rect.height / 2,
    w: rect.width,
    h: rect.height,
    gridLeft: rect.left - c * rect.width,
    gridTop: rect.top - r * rect.height,
    curX: x,
    curY: y
  };
}

function activateDrag() {
  selectSquare(Number(drag.tile.dataset.index));
  drag.tile.classList.remove("sliding");
  drag.tile.classList.add("dragging");
  board.classList.add("is-dragging");
  paintDrag();
}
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
  drag.curX = event.clientX;
  drag.curY = event.clientY;
  if (!suppressClick) {
    const threshold = event.pointerType === "touch" ? 6 : 2;
    if (Math.hypot(drag.curX - drag.x, drag.curY - drag.y) < threshold) return;
    suppressClick = true;
    if (!canPremove()) cancelBot();
    activateDrag();
    return;
  }
  if (dragFrame === null) dragFrame = requestAnimationFrame(paintDrag);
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
  if (dragFrame !== null) {
    cancelAnimationFrame(dragFrame);
    dragFrame = null;
  }
  clearDragHover();
  board.classList.remove("is-dragging");
  const targetIdx = suppressClick && event.type === "pointerup" ? dragSquareAt(event.clientX, event.clientY) : -1;
  const drop = { x: event.clientX - drag.cx, y: event.clientY - drag.cy };
  drag.tile.classList.remove("dragging");
  drag.tile.style.removeProperty("--dx");
  drag.tile.style.removeProperty("--dy");
  drag = null;
  if (suppressClick) {
    if (event.type !== "pointerup") {
      selectSquare(null);
    } else {
      const opts = targetIdx < 0 ? [] : canPremove()
        ? filteredPremoveOptions(selected, targetIdx)
        : moveOptions(selected, targetIdx);
      if (opts.length) pick(targetIdx, drop, event.altKey);
      else selectSquare(null);
    }
  }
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
    clearGameReview();
    renderMoves();
    refreshLine();
  } else if (action === "delete" && line.deleteFrom(id)) {
    clearGameReview();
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
  const previous = line.node;
  if (["first", "previous", "next", "last"].includes(step)) line.step(step);
  else line.goNode(step);
  if (previous === line.node) return;
  const effect = moveEffects.get(line.current);
  if (effect) playSound(effect.cue);
  // Only adjacent positions represent a single continuous move.
  const reverse = previous.parent === line.node;
  const slide = reverse ? moveEffects.get(previous.pos) : line.node.parent === previous && effect;
  refreshLine(slide ? { move: slide.move, reverse } : null);
}
moves.onclick = event => {
  const move = event.target.closest("[data-node]");
  if (move) navigate(move.dataset.node);
};
navigation.onclick = event => {
  const button = event.target.closest("[data-step]");
  if (button && !button.disabled) navigate(button.dataset.step);
};

function handlePreviewKeydown(event) {
  if (!preview.open || !line) return;
  if (settingsDialog.open || formation.open || choice.open || gameConfirm.open || gameResult.open) return;
  if (event.key === "Escape" && !engineOptions.hidden && !settings.open && moveMenu.hidden) {
    event.preventDefault();
    expandEngineSettings(false);
    engineSettings.focus();
    return;
  }
  if (engineOptions.contains(event.target)) return;
  if (event.target?.closest?.("input, select, textarea")) return;
  const keys = {
    Home: "first",
    ArrowUp: "first",
    ArrowLeft: "previous",
    ArrowRight: "next",
    ArrowDown: "last",
    End: "last"
  };
  if (event.key === "Escape" && !moveMenu.hidden) {
    event.preventDefault();
    closeMoveMenu();
  } else if (event.key === "Escape" && settings.open) {
    event.preventDefault();
    settings.open = false;
    settings.querySelector("summary").focus();
  } else if (event.key === "Escape" && premoveQueue.length) {
    event.preventDefault();
    clearPremoves();
    selected = null;
    syncPremoveView();
    updateSession();
  } else if (keys[event.key] && !event.altKey && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    navigate(keys[event.key]);
  }
}
window.addEventListener("keydown", handlePreviewKeydown);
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

function clearResultTimer() {
  if (resultTimer !== null) {
    clearTimeout(resultTimer);
    resultTimer = null;
  }
}

function formatResultReason(reason) {
  const clean = String(reason || "").trim();
  const normalized = {
    "you resigned": "By Resignation",
    "resignation": "By Resignation",
    "draw agreed": "By Agreement",
    "time out": "By Timeout",
    "timeout": "By Timeout",
    "king captured": "By King Capture",
    "checkmate": "By Checkmate",
    "stalemate": "By Stalemate",
    "threefold repetition": "By Repetition",
    "insufficient material": "By Insufficient Material",
    "fifty-move rule": "By 50-Move Rule"
  }[clean.toLowerCase()];
  if (normalized) return normalized;
  return /^by\b/i.test(clean) ? clean : "By " + clean;
}

function showGameResult(reason, delayMs = 0) {
  clearResultTimer();
  const raw = line.current.result || "";
  const winner = raw.startsWith("White wins") ? "White" : raw.startsWith("Black wins") ? "Black" : null;
  const botName = (levelNames[activeMatch.level] || "Club") + " Bot";
  const title = !winner ? "Draw" : winner === human ? "You Won!" : botName + " Won";
  const summary = formatResultReason(reason);
  const summaryEl = document.querySelector("#result-summary");
  document.querySelector("#result-title").textContent = title;
  summaryEl.textContent = summary;
  summaryEl.dataset.reason = summary;

  const badge = document.querySelector("#result-badge");
  const outcome = !winner ? "draw" : winner === human ? "win" : "loss";
  gameResult.dataset.outcome = outcome;
  badge.classList.toggle("loss", outcome === "loss");
  badge.classList.toggle("draw", outcome === "draw");
  badge.innerHTML = '<svg aria-hidden="true"><use href="' + (!winner ? "#draw-icon" : winner === human ? "#crown" : "#result-flag") + '"/></svg>';

  document.querySelector("#result-score").textContent = winner === "White" ? "1 – 0" : winner === "Black" ? "0 – 1" : "½ – ½";
  for (const sideEl of document.querySelectorAll("[data-result-side]")) {
    const s = sideEl.dataset.resultSide;
    sideEl.classList.toggle("winner", winner === s);
    sideEl.querySelector(".result-player").textContent = s === human ? "You" : botName;
  }

  let plies = 0, captures = 0;
  for (let n = line.root.children[0]; n; n = n.children[0]) {
    plies++;
    if (n.pos.notation?.includes("x")) captures++;
  }
  document.querySelector("#stat-moves").textContent = String(Math.ceil(plies / 2));
  document.querySelector("#stat-time").textContent = activeMatch.time?.label || "—";
  document.querySelector("#stat-captures").textContent = String(captures);

  playAgain.hidden = false;
  const open = () => {
    resultTimer = null;
    if (!preview.open || !human || !activeMatch || !line?.current?.result || gameResult.open) return;
    if (settingsDialog.open) settingsDialog.close();
    playAgain.focus({ preventScroll: true });
    gameResult.showModal();
    showResultEffect(gameResult, prefs, winner === human);
  };
  if (delayMs > 0) resultTimer = setTimeout(open, delayMs);
  else open();
}

let pgnCopyTimer = null;
document.querySelector("#copy-result-pgn").onclick = async () => {
  if (!line) return;
  let leaf = line.root;
  while (leaf.children[0]) leaf = leaf.children[0];
  const pgn = line.variationPgn(leaf.id);
  if (!pgn) return;
  try {
    await navigator.clipboard.writeText(pgn);
    const summaryEl = document.querySelector("#result-summary");
    summaryEl.textContent = "PGN copied to clipboard";
    clearTimeout(pgnCopyTimer);
    pgnCopyTimer = setTimeout(() => {
      if (summaryEl.dataset.reason) summaryEl.textContent = summaryEl.dataset.reason;
    }, 2000);
  } catch {}
};

function askGameAction(action) {
  if (!liveGame() || gameConfirm.open) return;
  cancelBot();
  clearPremoveTimer();
  settings.open = false;
  closeMoveMenu();
  if (!prefs.confirmEnd && (action === "draw" || action === "resign")) {
    line.step("last");
    const finished = action === "draw" ? line.agreeDraw(true, true) :
      line.resign(human, { allowResignation: true });
    if (!finished) return;
    playSound("game_end");
    refreshLine();
    showGameResult(action === "draw" ? "Draw agreed" : "You resigned");
    return;
  }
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
      else if (line.side === human && line.cursor === line.last && premoveQueue.length) schedulePremove();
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
playAgain.onclick = () => {
  clearResultTimer();
  if (!gameResult.open) gameResult.showModal();
};
document.querySelector("#review-game").onclick = () => gameResult.close();
document.querySelector("#analyze-game").onclick = () => {
  if (!line) return;
  reviewSide = human || "White";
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
  if (line.root.children.length) startGameReview();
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
        clearGameReview();
        line = new AnalysisLine(newPosition(mode));
        moves.replaceChildren();
        refreshLine();
      }
    };
    formation.showModal();
  };
}

function openBoard(player = null) {
  clearResultTimer();
  clearGameReview();
  clearPremoves();
  human = player;
  line = new AnalysisLine(human ? activeMatch.position : newPosition("analysis"));
  moves.replaceChildren();
  playAgain.hidden = true;
  document.querySelector('[data-formation="analysis"]').hidden = !!human;
  flipped = player === "Black";
  if (prefs.whiteAlwaysBottom) flipped = false;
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

const pieceLessons = [
  { code: "P", name: "Pawn", targets: ["b3", "c4", "d5", "g5", "h4", "i3"],
    description: "Pawns advance straight ahead and capture one square diagonally forward. On the last playable square, promote to a Queen, Rook, Bishop or Knight.",
    normal: "On the first move:\nc2 or h2: can move 1, 2, or 3 squares\nd3 or g3: can move 1 or 2 squares\ne4 or f4: can move only 1 square\nLater advances are one square.",
    capture: "Select a pawn to see its diagonal captures. En passant also lets a pawn intercept an adjacent pawn immediately after a two- or three-square advance." },
  { code: "N", name: "Knight", targets: ["c6", "g4"],
    description: "A Knight jumps two squares along one axis and one across. It can jump over other pieces.",
    normal: "Look for the L-shaped jumps. Each jump changes square color.",
    capture: "Jump onto either opposing pawn to capture it." },
  { code: "B", name: "Bishop", targets: ["b8", "g3"],
    description: "A Bishop slides diagonally along an open path. Its ordinary moves stay on one square color.",
    normal: "Follow the diagonals from e5 and try a long move.",
    capture: "Capture the first opponent on a diagonal. You cannot slide through it." },
  { code: "R", name: "Rook", targets: ["b5", "e8"],
    description: "A Rook slides horizontally or vertically. It can also take part in castling with the King.",
    normal: "Follow a row or column from e5.",
    capture: "Capture the first opponent along a row or column." },
  { code: "Q", name: "Queen", targets: ["e8", "h5", "b2"],
    description: "The Queen combines Rook and Bishop movement. It slides in any straight or diagonal direction.",
    normal: "Try moving along a diagonal, then along a row or column.",
    capture: "Capture along any open line. An occupied square blocks the path beyond it." },
  { code: "K", name: "King", targets: ["d6"],
    description: "The King normally moves one square in any direction. Losing your King ends the game.",
    normal: "Castling requires an unmoved King and Rook, a clear path and safe King squares.",
    capture: "Move the King one square diagonally from e5 to capture the undefended pawn on d6. The King can never capture a Wizard." },
  { code: "W", name: "Wizard", targets: ["e8", "h5", "b2"],
    description: "The Wizard moves like a Queen. An opposing King cannot capture it, and promotion cannot replace it.",
    normal: "Try a straight move and a diagonal move. Like the Queen, the Wizard cannot jump over pieces.",
    capture: "Capture the first opponent along an open line. Opposing pieces other than the King can capture the Wizard." }
];

function lessonIcon(code) {
  const tile = document.createElement("i");
  tile.dataset.piece = code;
  tile.setAttribute("aria-hidden", "true");
  return tile;
}

function openZoneLesson() {
  const dialog = document.querySelector("#zones");
  const surface = dialog.querySelector("#zone-board");
  const caption = dialog.querySelector("#zone-caption");
  const gallery = dialog.querySelector("#zone-pieces");
  const controls = dialog.querySelectorAll("[data-zone], [data-rook]");
  const coordinates = side => friendlyZoneSquares(side).map(squareName).join(", ");

  function showExample(button) {
    for (const control of controls) control.setAttribute("aria-pressed", control === button);
    const { zone, rook } = button.dataset;
    const cells = diagram.replace(/[a-z]/gi, ".").split("");
    const from = rook ? squareIndex(rook) : null;
    if (rook) {
      cells[squareIndex("c1")] = "K";
      cells[squareIndex("h10")] = "k";
      cells[from] = "R";
    }
    const position = { ...initialPosition(), cells: cells.join(""), rookRights: [] };
    renderGrid(surface, false, { position, options: {}, revealFrom: from });
    if (zone) {
      const sides = zone === "both" ? ["White", "Black"] : [zone];
      for (const side of sides) {
        for (const index of friendlyZoneSquares(side)) {
          surface.querySelector('[data-square="' + index + '"]').classList.add("zone-highlight");
        }
      }
      caption.textContent = sides.map(side => side + " · " + coordinates(side)).join("\n");
      return;
    }

    const toggle = surface.querySelector("button");
    const moves = legalMoves(position).filter(move => move.from === from);
    const extra = moves.filter(move => move.virtual).length;
    const prompt = "Select the White Rook on " + rook + " to see its moves.";
    caption.textContent = prompt;
    toggle.setAttribute("aria-label", "White Rook on " + rook);
    toggle.setAttribute("aria-pressed", "false");
    toggle.onclick = () => {
      const reveal = toggle.getAttribute("aria-pressed") === "false";
      toggle.setAttribute("aria-pressed", reveal);
      for (const move of moves) {
        const tile = surface.querySelector('[data-square="' + move.to + '"]');
        tile.classList.toggle("target", reveal);
        tile.classList.toggle("projected", reveal && move.virtual);
      }
      caption.textContent = reveal ? (moves.length - extra) + " ordinary moves · " + extra + " extra moves" : prompt;
    };
  }

  for (const { code, name } of pieceLessons) {
    const item = document.createElement("span");
    item.append(lessonIcon(code), name);
    gallery.append(item);
  }
  applyBoardTheme(surface, prefs.theme);
  for (const button of controls) button.onclick = () => {
    showExample(button);
    dialog.scrollTop = 0;
  };
  showExample(dialog.querySelector('[data-zone="both"]'));
  dialog.onclose = () => {
    surface.replaceChildren();
    gallery.replaceChildren();
  };
  dialog.showModal();
  dialog.scrollTop = 0;
}

function drawPromotion(surface, status, step, side) {
  const black = side === "Black";
  const cells = diagram.replace(/[a-z]/gi, ".").split("");
  const options = {};
  if (step.map) {
    renderGrid(surface, black, { position: { cells }, options });
    for (const tile of surface.querySelectorAll("[data-square]")) {
      if (isPromotionSquare(Number(tile.dataset.square), side)) tile.classList.add("promotion-square");
    }
    status.textContent = "Gold outlines mark all ten promotion squares for " + side + ".";
    return;
  }

  const start = black ? step.black : step.white;
  const from = squareIndex(start);
  cells[squareIndex("d5")] = "K";
  cells[squareIndex("g6")] = "k";
  cells[from] = black ? "p" : "P";
  if (step.enemy) cells[squareIndex(step.enemy[black ? 1 : 0])] = black ? "N" : "n";
  const exercise = new AnalysisLine({ ...initialPosition({ first: side }), cells: cells.join(""), rookRights: [] });

  function play(move) {
    exercise.record(move.from, move.to, move.promotion || "");
    const dest = squareName(move.to);
    if (move.promotion && step.explore) {
      // Give the promoted piece one solo practice move without an opponent reply.
      const solo = { ...exercise.current, side, result: null };
      showPiece(solo, move.to, false);
      return;
    }
    renderGrid(surface, black, { position: exercise.current, options });
    if (move.promotion) {
      const name = pieceLessons.find(item => item.code === move.promotion).name;
      status.textContent = (move.capture ? "Captured and promoted" : "Promoted") + " to " + name + " on " + dest + ".";
    } else {
      status.textContent = dest + " is not the last square on this file. Reset and try again.";
    }
  }

  function showPiece(position, source, reveal) {
    const targets = new Map();
    if (reveal) {
      for (const move of legalMoves(position)) {
        if (move.from !== source) continue;
        if (!targets.has(move.to)) targets.set(move.to, []);
        targets.get(move.to).push(move);
      }
    }
    renderGrid(surface, black, { position, options, revealFrom: source, practice: { from: source, targets } });
    const button = surface.querySelector(".selected");
    const name = pieceLessons.find(item => item.code === position.cells[source].toUpperCase()).name;
    button.setAttribute("aria-label", side + " " + name + " on " + squareName(source));
    button.setAttribute("aria-pressed", reveal);
    button.onclick = () => showPiece(position, source, !reveal);
    status.textContent = "Select the " + name + " on " + squareName(source) + " to see its moves.";
    if (!reveal) return;
    status.textContent = "Choose a marked square.";
    for (const [to, choices] of targets) {
      const target = surface.querySelector('[data-square="' + to + '"]');
      target.onclick = () => {
        if (choices[0].promotion) showMoveChoices(choices, play);
        else if (source === from) play(choices[0]);
        else {
          const moved = applyMove(position, choices[0]);
          renderGrid(surface, black, { position: moved, options });
          status.textContent = name + " moved to " + squareName(to) + ". Reset to try another piece.";
        }
      };
      if (step.challenge || !choices[0].promotion) continue;
      const arrow = document.createElement("i");
      arrow.className = "route-start " + (choices[0].capture ? "diagonal" : "advance");
      arrow.style.setProperty("--distance", 1);
      if (black && choices[0].capture) arrow.style.transform = "rotate(135deg)";
      button.append(arrow);
      status.textContent = "Follow the arrow to " + squareName(to) + " and choose a piece.";
    }
  }
  showPiece(exercise.current, from, false);
}

function drawCastling(surface, status, controls, step, side) {
  const black = side === "Black";
  const rank = black ? "10" : "1";
  const home = file => squareIndex(file + rank);
  const king = home("f");
  const names = { K2: "Short", Q2: "Very Long", Q3: "Mini Long" };
  const scenarios = [
    { label: "Clear path" },
    { label: "Block short", block: "g", note: "The Knight blocks the short castle." },
    { label: "Block long", block: "d", note: "The Knight blocks the c-file Rook, preventing both long castles." },
    { label: "In check", attack: "f", note: "The King cannot castle out of check." },
    { label: "Attack d" + rank, attack: "d", note: "Very Long lands under attack. Mini Long stops on e" + rank + "." },
    { label: "Attack e" + rank, attack: "e", note: "Very Long crosses this square and Mini Long lands on it." },
    { label: "Attack g" + rank, attack: "g", note: "The short castle would land under attack." },
    { label: "King moved", moved: "f", note: "The King returned home, but it lost both castling rights." },
    { label: "Rook moved", moved: "c", note: "The c-file Rook returned home. Only the other Rook can castle." }
  ];
  const tile = index => surface.querySelector('[data-square="' + index + '"]');
  const cells = diagram.replace(/[a-z]/gi, ".").split("");
  cells[king] = black ? "k" : "K";
  cells[home("c")] = cells[home("h")] = black ? "r" : "R";
  const enemy = squareIndex(black ? "b2" : "b9");
  cells[enemy] = black ? "K" : "k";
  let position, castles;

  function arrow(from, to, offset) {
    const mark = document.createElement("i");
    mark.className = "route-start castle-arrow";
    mark.style.setProperty("--distance", Math.abs(to - from));
    mark.style.setProperty("--direction", (to < from) !== black ? 1 : -1);
    mark.style.setProperty("--offset", offset);
    tile(from).append(mark);
  }

  function play(move) {
    const result = applyMove(position, move);
    renderGrid(surface, black, { position: result, options: {} });
    animateSlide({ move }, surface);
    status.textContent = names[move.castle] + " · " + moveNotation(move) + " · King on " +
      squareName(move.to) + ", Rook on " + squareName(move.rookTo) + ".";
    if (step.challenge) for (const button of controls.children) button.disabled = true;
    surface.closest("dialog").scrollTop = 0;
  }

  function setup(example) {
    const layout = cells.slice();
    if (example.block) layout[home(example.block)] = black ? "n" : "N";
    if (example.attack) layout[squareIndex(example.attack + (black ? "6" : "5"))] = black ? "R" : "r";
    const line = new AnalysisLine({ ...initialPosition({ first: side }), cells: layout.join(""), rookRights: [home("c"), home("h")] });
    if (example.moved) {
      const source = home(example.moved);
      const away = squareIndex(example.moved + (black ? "9" : "2"));
      line.record(source, away);
      line.record(enemy, enemy - 1);
      line.record(away, source);
      line.record(enemy - 1, enemy);
    }
    position = line.current;
    castles = line.legal.filter(move => move.castle && (!step.castle || move.castle === step.castle));
    const guided = step.castle && castles[0];
    const targetFor = move => castleTarget(move, "rook");
    function render(selected) {
      const targets = new Map();
      if (selected) for (const move of castles) targets.set(targetFor(move), [move]);
      renderGrid(surface, black, { position, options: {}, revealFrom: king,
        practice: { from: selected ? king : null, targets } });
      if (example.attack) tile(home(example.attack)).classList.add("castle-attack");
      const toggle = tile(king);
      toggle.setAttribute("aria-label", side + " King on " + squareName(king));
      toggle.setAttribute("aria-pressed", selected);
      toggle.onclick = () => render(!selected);
      if (guided && selected) {
        arrow(king, guided.to, "-21%");
        arrow(guided.rookFrom, guided.rookTo, "21%");
      }
      for (const [to, [move]] of targets) tile(to).onclick = () => play(move);
      const available = castles.map(move => names[move.castle] + " (" + squareName(targetFor(move)) + ")").join(", ");
      status.textContent = (example.note ? example.note + " " : "") +
        (!castles.length ? "No castle available." : selected ? "Choose " + available + "." : "Select the King on " + squareName(king) + ".");
    }
    render(false);
    surface.closest("dialog").scrollTop = 0;
  }

  controls.replaceChildren();
  controls.hidden = !step.restrictions && !step.challenge;
  if (step.restrictions) {
    for (const example of scenarios) {
      const button = document.createElement("button");
      button.textContent = example.label;
      button.setAttribute("aria-pressed", example === scenarios[0]);
      button.onclick = () => {
        for (const option of controls.children) option.setAttribute("aria-pressed", option === button);
        setup(example);
      };
      controls.append(button);
    }
  } else if (step.challenge) {
    for (const [code, label] of Object.entries(names)) {
      const button = document.createElement("button");
      button.textContent = label;
      button.onclick = () => {
        const move = castles.find(item => item.castle === code);
        if (move) {
          status.textContent = "Correct! Select the King on f" + rank + ", then d" + rank + " to castle.";
          surface.closest("dialog").scrollTop = 0;
          return;
        }
        status.textContent = code === "K2" ? "The Knight blocks short castling. Try again." :
          "The Rook attacks d" + rank + ". The King cannot land there. Try again.";
        surface.closest("dialog").scrollTop = 0;
      };
      controls.append(button);
    }
  }
  setup(step.challenge ? { attack: "d", block: "g" } : scenarios[0]);
}

function lessonArrow(origin, from, to, black = false) {
  const dx = (to % 10 - from % 10) * (black ? -1 : 1);
  const dy = (Math.floor(to / 10) - Math.floor(from / 10)) * (black ? -1 : 1);
  const arrow = document.createElement("i");
  arrow.className = "route-start advance";
  arrow.style.setProperty("--distance", Math.hypot(dx, dy));
  arrow.style.transform = "rotate(" + Math.atan2(-dy, -dx) + "rad)";
  origin.classList.add("advance-source");
  origin.append(arrow);
}

function drawCheckLesson(surface, status, step, side, captureLesson) {
  const black = side === "Black";
  const square = name => squareIndex(black ? name[0] + (11 - Number(name.slice(1))) : name);
  const tile = index => surface.querySelector('[data-square="' + index + '"]');
  const cells = diagram.replace(/[a-z]/gi, ".").split("");
  for (const [name, code] of Object.entries(step.pieces)) {
    cells[square(name)] = !black ? code : pieceColor(code) === "White" ? code.toLowerCase() : code.toUpperCase();
  }
  const line = new AnalysisLine({ ...initialPosition({ first: side }), cells: cells.join(""), rookRights: [] });
  const sources = new Set(step.sources.map(square));
  const king = cells.indexOf(black ? "k" : "K");
  const opposingKing = cells.indexOf(black ? "K" : "k");
  const options = {};

  function attackArrow(origin, destination) {
    lessonArrow(tile(origin), origin, destination, black);
    if (cells[origin] === ".") tile(origin).classList.add("check-origin");
  }

  function markCheck() {
    if (!line.inCheck) return;
    const index = line.current.cells.indexOf(line.side === "White" ? "K" : "k");
    tile(index).classList.add("check-threat");
  }

  function play(move) {
    const defending = line.inCheck;
    line.record(move.from, move.to);
    const position = line.current;
    const reply = line.legal.find(item => item.capture?.toUpperCase() === "K");
    if (reply) {
      const targets = new Map([[reply.to, [reply]]]);
      renderGrid(surface, black, { position, options, practice: { from: reply.from, targets } });
      attackArrow(reply.from, reply.to);
      status.textContent = "The King is still exposed. Select it to see the opposing Rook capture it.";
      tile(reply.to).onclick = () => {
        line.record(reply.from, reply.to);
        renderGrid(surface, black, { position: line.current, options });
        animateSlide({ move: reply }, surface);
        status.textContent = line.current.result;
      };
    } else {
      renderGrid(surface, black, { position, options });
      markCheck();
      if (position.result) status.textContent = position.result;
      else if (captureLesson) status.textContent = "The opposing King is still on the board. Reset and try another move.";
      else if (defending) {
        status.textContent = move.capture ? "You captured the attacker." :
          move.from === king ? "The King escaped check." : "The Bishop blocked the attack.";
      } else {
        status.textContent = line.inCheck ? "Check, but the King can escape. Reset and try again." :
          "That move did not give check. Reset and try again.";
      }
    }
    animateSlide({ move }, surface);
  }

  function render(from = null) {
    const targets = new Map();
    const unsafe = [];
    for (const move of line.legal) {
      if (move.from !== from) continue;
      if (step.captureGuide && move.to !== opposingKing) continue;
      // The pawn is the deliberate example of ignoring check. Only show safe defenses otherwise.
      if (line.inCheck && move.piece.toUpperCase() !== "P" && kingAttacked(applyMove(line.current, move), side)) {
        if (from === king) unsafe.push(move.to);
        continue;
      }
      targets.set(move.to, [move]);
    }
    renderGrid(surface, black, { position: line.current, options, practice: { sources, from, targets } });
    markCheck();
    for (const index of unsafe) tile(index).classList.add("check-threat");
    for (const index of sources) {
      const button = tile(index);
      const name = pieceLessons.find(item => item.code === cells[index].toUpperCase()).name;
      button.classList.add("check-source");
      button.setAttribute("aria-label", side + " " + name + " on " + squareName(index));
      button.setAttribute("aria-pressed", from === index);
      button.onclick = () => render(from === index ? null : index);
    }
    for (const [to, [move]] of targets) tile(to).onclick = () => play(move);
    if (step.attack) attackArrow(square(step.attack), king);
    if (step.pin) attackArrow(square(step.pin), square(step.sources[0]));
    if (step.captureGuide && targets.has(opposingKing)) {
      const origin = square(step.captureGuide);
      attackArrow(origin, opposingKing);
      status.textContent = "Capture the King on " + squareName(opposingKing) +
        (origin !== from ? " through " + squareName(origin) : "") + ".";
    } else if (from !== null && step.goal) {
      const arrow = document.createElement("i");
      arrow.className = "route-start diagonal";
      if (black) arrow.style.transform = "rotate(135deg)";
      tile(from).append(arrow);
      status.textContent = "Try " + squareName(square(step.goal)) + " to deliver checkmate.";
    } else if (from !== null) {
      status.textContent = from === king ? "Green dots are safe escapes. Red squares are attacked." :
        cells[from].toUpperCase() === "P" ? "Advance the pawn to see what happens if you ignore check." :
        "Choose a marked square.";
    } else {
      status.textContent = line.inCheck ? "Check! " + side + " to move. " + step.prompt : side + " to move. " + step.prompt;
    }
  }
  render();
}

function runDrawExercise(surface, status, actions, step) {
  const tile = index => surface.querySelector('[data-square="' + index + '"]');
  const scrollTop = () => { surface.closest("dialog").scrollTop = 0; };
  function position(pieces, side = "White", quiet = 0) {
    const cells = diagram.replace(/[a-z]/gi, ".").split("");
    for (const [name, code] of Object.entries(pieces)) cells[squareIndex(name)] = code;
    return new AnalysisLine({ ...initialPosition(), cells: cells.join(""), side, quiet, rookRights: [] });
  }
  function buttons(labels, choose) {
    actions.replaceChildren();
    actions.hidden = !labels.length;
    labels.forEach((label, index) => {
      const button = document.createElement("button");
      button.textContent = label;
      button.onclick = () => {
        choose(index);
        scrollTop();
      };
      actions.append(button);
    });
  }
  function boardView(line, moves = [], play) {
    const targets = new Map(moves.map(move => [move.to, [move]]));
    renderGrid(surface, false, { position: line.current, options: {}, practice: { targets } });
    for (const move of moves) {
      tile(move.to).onclick = () => play(move);
      const origin = tile(move.from);
      origin.classList.add("check-origin");
      if (move.piece !== "N") lessonArrow(origin, move.from, move.to);
    }
  }
  function guide(line, pairs, play) {
    const moves = pairs.map(([start, end]) => line.choices(squareIndex(start), squareIndex(end))[0]);
    boardView(line, moves, play);
    buttons(pairs.map(([a, b]) => a + " → " + b), index => play(moves[index]));
  }
  function finish(line, move) {
    line.record(move.from, move.to);
    boardView(line);
    animateSlide({ move }, surface);
    status.textContent = line.current.result;
  }

  actions.replaceChildren();
  actions.hidden = true;
  const base = { f1: "K", f10: "k", a5: "R" };
  if (step.kind === "stalemate") {
    const line = position({ f1: "K", e6: "Q", c10: "k" });
    status.textContent = "Move the Queen to e9 to leave Black without a safe move.";
    guide(line, [["e6", "e9"]], move => {
      finish(line, move);
      actions.hidden = true;
      for (const name of ["b9", "c9", "d9", "d10"]) tile(squareIndex(name)).classList.add("check-threat");
      status.textContent += ". All four exits are attacked, but the King on c10 is safe.";
    });
  } else if (step.kind === "repeat") {
    const line = position(base);
    const cycle = [["f1", "g1"], ["f10", "g10"], ["g1", "f1"], ["g10", "f10"]];
    function advance(move) {
      if (move) line.record(move.from, move.to);
      const count = line.positions.filter(pos => pos.key === line.root.pos.key).length;
      const counter = "Starting position · " + count + " / 3";
      if (line.current.result) {
        actions.hidden = true;
        boardView(line);
        status.textContent = counter + " · " + line.current.result;
      } else {
        const pair = cycle[line.cursor % cycle.length];
        guide(line, [pair], advance);
        status.textContent = counter + " · " + line.side + " plays " + pair.join(" → ");
      }
      if (move) animateSlide({ move }, surface);
    }
    advance();
  } else if (step.kind === "quiet") {
    const line = position({ ...base, a6: "n", h2: "P" }, "White", 99);
    status.textContent = "Quiet half-moves · 99 / 100 · Choose a move.";
    guide(line, [["a5", "b5"], ["a5", "a6"], ["h2", "h3"]], move => {
      finish(line, move);
      actions.hidden = true;
      status.textContent = "Quiet half-moves · " + line.current.quiet + " / 100 · " +
        (line.current.result || (move.capture ? "Capture resets the count." : "Pawn move resets the count."));
    });
  } else if (step.kind === "material") {
    const examples = [
      [{ f1: "K", f10: "k", g2: "p" }, "f1", "g2", "Capture the last pawn to leave only the Kings."],
      [{ b3: "K", d1: "B", c1: "k" }, "d1", "e2", "Move the Bishop to e2 to deliver projected checkmate."],
      [{ a2: "K", g1: "N", c1: "k" }, "g1", "e2", "Move the Knight to e2 to deliver projected checkmate."]
    ];
    function showMaterial(index) {
      const [pieces, start, end, prompt] = examples[index];
      const line = position(pieces);
      status.textContent = prompt;
      boardView(line, line.choices(squareIndex(start), squareIndex(end)), move => finish(line, move));
      Array.from(actions.children).forEach((button, i) => button.setAttribute("aria-pressed", i === index));
    }
    buttons(["Bare Kings", "Bishop", "Knight"], showMaterial);
    showMaterial(0);
  } else if (step.kind === "agreement") {
    const line = position(base);
    boardView(line);
    status.textContent = "White can offer a draw. Black decides whether to accept.";
    buttons(["White offers a draw"], () => {
      status.textContent = "White has offered a draw. Black can accept or decline.";
      buttons(["Accept", "Decline"], index => {
        const agreed = line.agreeDraw(true, index === 0);
        status.textContent = agreed ? line.current.result : "Black declined. Play continues.";
        actions.hidden = true;
      });
    });
  } else {
    const quiz = [
      { f1: "K", c10: "k", e9: "Q" },
      { f1: "K", c10: "k", e8: "Q" },
      { b8: "K", c10: "k", c9: "Q" }
    ];
    function question(index) {
      const line = position(quiz[index], "Black");
      boardView(line);
      status.textContent = "Position " + (index + 1) + " / 3 · Black to move. What is the outcome?";
      const answer = !line.current.result ? "Playable" : line.inCheck ? "Checkmate" : "Stalemate";
      const labels = ["Checkmate", "Stalemate", "Playable"];
      buttons(labels, choice => {
        if (labels[choice] !== answer) {
          status.textContent = line.inCheck ? "The King is in check. Can it escape?" : "The King is safe on c10. Can it move safely?";
          return;
        }
        status.textContent = "Correct! " + (line.current.result || "The King can escape check.");
        if (index + 1 < quiz.length) buttons(["Next position"], () => question(index + 1));
        else {
          actions.hidden = true;
          status.textContent += " · All three solved.";
        }
      });
    }
    question(0);
  }
}

function openMechanicsLesson(topic) {
  const dialog = document.querySelector("#projection");
  const surface = dialog.querySelector("#projection-board");
  const status = dialog.querySelector("#projection-status");
  const blocker = dialog.querySelector("#projection-blocker");
  const previous = dialog.querySelector("#projection-previous");
  const next = dialog.querySelector("#projection-next");
  const compare = dialog.querySelector("#wizard-compare");
  const wizard = topic === "wizard";
  const pawn = topic === "pawn";
  const ep = topic === "en-passant";
  const replay = dialog.querySelector("#ep-replay");
  replay.hidden = !ep;
  const promotion = topic === "promotion";
  const castling = topic === "castling";
  const check = topic === "check";
  const kingCapture = topic === "king-capture";
  const kingLesson = check || kingCapture;
  const draws = topic === "draws";
  const drawActions = dialog.querySelector("#draw-actions");
  drawActions.hidden = true;
  const examples = dialog.querySelector("#castle-examples");
  examples.hidden = true;
  const sides = dialog.querySelector("#promotion-side");
  sides.hidden = !promotion && !castling && !kingLesson;
  let side = "White";
  dialog.querySelector(".practice-key span:last-child").hidden = pawn || ep || promotion;
  const titles = { projection: "Projection Mechanics", wizard: "Wizard Mechanics", pawn: "Pawn Rules",
    "en-passant": "En Passant", promotion: "Pawn Promotion", castling: "Castling", check: "Check and Checkmate",
    "king-capture": "King Capture", draws: "Draw Conditions" };
  const title = titles[topic];
  dialog.querySelector("h2").textContent = title;
  surface.setAttribute("aria-label", title + " exercise");
  dialog.querySelector("#mechanic-summary").textContent = draws ? "About these rules" : kingCapture ? "Checkmate or King Capture?" :
    topic === "projection" ? "How projection works" : "Remember";
  dialog.querySelector("#mechanic-rule").textContent = draws
    ? "These examples show how the app awards draws. The exact conditions and thresholds have not been officially verified."
    : kingCapture
    ? "Checkmate ends the game with the King still on the board. In a King Capture, the winning piece takes the King’s square and removes it."
    : check
    ? "In Chess Infinitum, you may ignore check and risk losing your King. Checkmate ends the game immediately, before the King is captured."
    : castling
    ? "The King and participating Rook must be unmoved, with every square between them empty. The King cannot start in check, cross an attacked square or land on one."
    : promotion
    ? "On the last playable square of its destination file, a pawn must become a Queen, Rook, Bishop or Knight. You cannot choose a King or Wizard."
    : ep
    ? "After a pawn advances two or three squares on its first move, you have one turn to intercept it. Move one square diagonally forward onto a square it crossed."
    : pawn
    ? "White advances toward rank 10 and Black toward rank 1. A pawn can take a shorter first step, but every square along the way must be clear."
    : wizard
    ? "A King can never capture a Wizard. Once captured, a Wizard cannot return, even through pawn promotion."
    : "In its own zone, any piece except a pawn can also move or attack from the other empty squares in that zone. The piece stays on its actual square until you move it.";
  const steps = draws ? [
    { kind: "stalemate", name: "Stalemate", hint: "Stalemate occurs when the side to move is not in check, has no safe move and cannot capture the opposing King. Red squares show the blocked escapes." },
    { kind: "repeat", name: "Threefold repetition", hint: "Follow the arrows to repeat the starting position three times. Each time, the same player must be next to move, with the same piece locations and move rights." },
    { kind: "quiet", name: "Fifty-move rule", hint: "The app declares a draw after 50 moves by each side without a capture or pawn move. Try a quiet Rook move, then reset to compare a capture or pawn advance." },
    { kind: "material", name: "Insufficient material", hint: "Only two Kings remain after the last pawn is captured. Compare the Bishop and Knight examples to see how either piece can still deliver mate through an Infinitum Square." },
    { kind: "agreement", name: "Draw by agreement", hint: "A draw offer ends the game only when both players agree. Play both roles in this local example." },
    { kind: "quiz", name: "Practice challenge", hint: "Classify three positions. Check whether the Black King is under attack and whether it has a safe move." }
  ] : kingCapture ? [
    { name: "What is King Capture?", pieces: { h1: "K", d4: "R", d8: "k" }, sources: ["d4"], captureGuide: "d4",
      prompt: "Select the Rook.", hint: "Select your Rook, then the exposed King inside the red circle to win. A King can be captured, but it can never capture a Wizard." },
    { name: "Ignoring check", pieces: { d4: "K", d8: "r", h10: "k", h2: "P" }, sources: ["h2"], attack: "d8",
      prompt: "Try advancing the pawn.", hint: "Moving the pawn leaves your King in the Rook’s path. After the pawn moves, play the opponent’s winning capture." },
    { name: "Projected King Capture", pieces: { h1: "K", e3: "R", f7: "k" }, sources: ["e3"], captureGuide: "f3",
      prompt: "Select the Rook in your zone.", hint: "Your Rook can attack from the empty square beside it. Follow the arrow to capture the King on the f-file." },
    { name: "Pinned piece King Capture", pieces: { d1: "K", d5: "Q", d8: "r", a5: "k" }, sources: ["d5"], pin: "d8", captureGuide: "d5",
      prompt: "Select the pinned Queen.", hint: "Your Queen shields your King from the enemy Rook. Capturing the opposing King ends the game before the Rook can reply." },
    { name: "Practice challenge", pieces: { h1: "K", e5: "N", b4: "R", g4: "B", f7: "k" }, sources: ["b4", "e5", "g4"],
      prompt: "Find the winning capture.", hint: "Which piece can take the opposing King in one move? Try the Rook, Bishop or Knight." }
  ] : check ? [
    { name: "What is check?", pieces: { d4: "K", d8: "r", h10: "k", h2: "P" }, sources: ["d4", "h2"], attack: "d8",
      prompt: "Select the King or the pawn.", hint: "The Rook attacks the King’s square. Move the King to safety, or advance the pawn to see why ignoring check is risky." },
    { name: "Escaping check", pieces: { d4: "K", d8: "r", h10: "k", b4: "B", a8: "R" }, sources: ["d4", "b4", "a8"], attack: "d8",
      prompt: "Try the King, Bishop or Rook.", hint: "Move the King, block the attack with the Bishop, or capture the attacker with the Rook. Reset to try all three defenses." },
    { name: "Projected check", pieces: { f4: "K", e8: "r", h10: "k" }, sources: ["f4"], attack: "f8",
      prompt: "Find a safe square for the King.", hint: "The Rook on the e-file attacks from the empty gold-outlined square in its zone. Move the King away from the projected attack." },
    { name: "What is checkmate?", pieces: { c10: "k", b8: "K", d8: "Q" }, sources: ["d8"], goal: "c9",
      prompt: "Select the Queen.", hint: "Follow the arrow to put the opponent in check. Your King protects the Queen and the opposing King has no safe escape." },
    { name: "Wizard checkmate", pieces: { c10: "k", h1: "K", d8: "W" }, sources: ["d8"], goal: "c9",
      prompt: "Select the Wizard.", hint: "Deliver checkmate next to the opposing King. The Wizard needs no defender because a King can never capture it." },
    { name: "Practice challenge", pieces: { f10: "k", a9: "R", c7: "R", h1: "K" }, sources: ["a9", "c7"],
      prompt: "Find checkmate in one move.", hint: "Choose either Rook. Can you attack the King while keeping every escape square covered?" }
  ] : castling ? [
    { name: "What is castling?", hint: "Castling moves the King and one Rook in a single turn. Select the King first. Choose the h-file Rook for Short, the c-file Rook for Very Long, or the d-square for Mini Long." },
    { name: "Short castling · O-O", castle: "K2", hint: "Select the King, then the h-file Rook. The King lands on the g-file and the Rook moves to the f-file." },
    { name: "Very Long castling · O-O-O", castle: "Q2", hint: "Select the King, then the c-file Rook. The King lands on the d-file and the Rook moves to the e-file." },
    { name: "Mini Long castling · O-O-O(e)", castle: "Q3", hint: "Select the King, then d1 for White or d10 for Black. The King stops on the e-file and the Rook moves to the f-file." },
    { name: "Castling restrictions", restrictions: true, hint: "Select the King to see what to click in green. Red marks an attacked square. Mini Long is safe if only the d-square is attacked because the King stops on the e-file." },
    { name: "Practice challenge", challenge: true, hint: "The Knight blocks one path and the enemy Rook attacks a landing square. Identify the available castle, then perform it on the board." }
  ] : promotion ? [
    { name: "What is promotion?", white: "e9", black: "e2",
      hint: "Advance the pawn one square and choose its replacement. The new piece takes the pawn’s place immediately." },
    { name: "Promotion squares", map: true,
      hint: "On files c through h, White promotes on rank 10 and Black on rank 1. On a, b, i and j, the shorter files end on rank 9 for White and rank 2 for Black." },
    { name: "Promotion choices", white: "f9", black: "f2", explore: true,
      hint: "Promote the pawn, then select the new piece to try a move. Reset to compare all four choices." },
    { name: "Promotion by capture", white: "c8", black: "c3", enemy: ["b9", "b2"],
      hint: "Capture the Knight on the b-file. The pawn promotes because it lands on the last playable square of that file." },
    { name: "Practice challenge", white: "b8", black: "b3", enemy: ["c9", "c2"], challenge: true,
      hint: "Which move promotes immediately? Try advancing straight ahead or capturing the Knight." }
  ] : ep ? [
    { name: "What is en passant?", advance: ["h9", "h7"], pieces: { g7: "P" },
      hint: "Black passed through h8. Move your pawn from g7 to the empty h8 square to capture the pawn on h7." },
    { name: "Two-square advance", advance: ["d8", "d6"], pieces: { e6: "P" },
      hint: "Black moved from d8 to d6. Select e6 and capture on d7, the square Black crossed." },
    { name: "Three-square advance", advance: ["c9", "c6"], pieces: { d7: "P", d6: "P" },
      hint: "Capture from d7 to c8 or from d6 to c7. Both remove the same pawn on c6. Replay the advance to try the other route." },
    { name: "Immediate capture", advance: ["d8", "d6"], pieces: { e6: "P", b4: "P" }, delay: true,
      hint: "Select e6 to see the capture on d7. Instead, move b4 to b5 and let Black reply. Select e6 again to see what changed." },
    { name: "Practice challenge", advance: ["h9", "h6"], pieces: { c5: "P", e6: "P", g6: "P" }, challenge: true,
      hint: "Watch Black’s move. Which White pawn can capture en passant? Select it and choose the square it should land on." }
  ] : pawn ? [
    { name: "First move", opening: true, hint: pieceLessons.find(item => item.code === "P").normal },
    { name: "Later advances", pieces: { c3: "P" },
      hint: "This pawn already moved from c2 to c3. Even though it took only one step, it can now advance just one square to c4." },
    { name: "Pawn captures", pieces: { e5: "P", d6: "p", f6: "n" },
      hint: "Capture the pawn on d6 or the Knight on f6. Both are one square diagonally forward. Moving straight to e6 captures nothing." },
    { name: "Blocked pawns", pieces: { c2: "P", h2: "P" }, blockers: { c3: "N", h3: "n" },
      hint: "Compare c2 and h2. Neither pawn can advance through a Knight, even an enemy one. Remove both Knights to see the paths open." },
    { name: "Pawns never project", pieces: { e8: "P" },
      hint: "This White pawn has reached Black’s zone. Pawns never project, so it can only advance from its actual square on e8 to e9." }
  ] : wizard ? [
    { name: "Wizard movement", from: "e5", goal: "b5", pieces: { e5: "W", g5: "P" },
      hint: "The Wizard moves like a Queen along ranks, files and diagonals. The pawn on g5 blocks h5. Try moving to b5." },
    { name: "Wizard immunity", immunity: true, pieces: { e4: "w" },
      hint: "Select the King, then try to capture the undefended Wizard on e4. Switch positions to try the same capture through an empty zone square." },
    { name: "Capturing the Wizard", from: "e5", goal: "b5", pieces: { e5: "R", b5: "w" },
      hint: "Other pieces can capture a Wizard. Select the White Rook and capture the Black Wizard on b5." },
    { name: "Wizard projection", from: "f2", origin: "e3", goal: "b3", pieces: { f2: "W" },
      hint: "The Wizard on f2 can also attack from e2, e3 and f3 while they are empty. Use e3 to reach b3." },
    { name: "Wizard checkmate", from: "d8", goal: "c9", diagonal: true, pieces: { d8: "W", c10: "k" },
      hint: "Move the Wizard to c9 beside the Black King. The King cannot capture it or escape, so the Wizard needs no defender." }
  ] : [
    { name: "Empty squares", hint: "From f2, the Rook can also use e2, e3 and f3. Try reaching b3 from the empty e3 square." },
    { name: "Friendly blocker", blocker: "N", hint: "A White Knight on e2 blocks the route to b2. Remove it and watch the gold dots change." },
    { name: "Enemy blocker", blocker: "n", hint: "A Black Knight on e2 also blocks the route to b2. You can capture the Knight, but you cannot move through it." },
    { name: "Projected capture", capture: true, hint: "Use the empty e3 square to capture the Black pawn on b3. Select the Rook, then the red circle." },
    { name: "No chain projection", hint: "The Rook can reach b3 from e3, but it cannot turn there and continue to b6 in the same move. Try landing on b3." }
  ];
  let current = 0, blocked = false, projectedKing = false;

  function pawnPosition(step) {
    const cells = [...diagram].map(piece => piece === "#" || (step.opening && piece === "P") ? piece : ".");
    cells[squareIndex("h1")] = "K";
    cells[squareIndex("h10")] = "k";
    for (const [square, piece] of Object.entries({ ...step.pieces, ...(blocked && step.blockers) })) {
      cells[squareIndex(square)] = piece;
    }
    if (ep) cells[squareIndex(step.advance[0])] = "p";
    return new AnalysisLine({ ...initialPosition({ first: ep ? "Black" : "White" }), cells: cells.join(""), rookRights: [] });
  }

  function startInterception(step, reset = false) {
    blocker.hidden = compare.hidden = true;
    const exercise = pawnPosition(step);
    const [start, end] = step.advance.map(squareIndex);
    const tile = index => surface.querySelector('[data-square="' + index + '"]');
    function slide(move, done) {
      animateSlide({ move }, surface);
      const landing = tile(move.to);
      const animations = landing.getAnimations({ subtree: true });
      if (!animations.length) return done();
      const buttons = surface.querySelectorAll("button");
      for (const button of buttons) button.disabled = true;
      Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
        if (!surface.contains(landing)) return;
        for (const button of buttons) button.disabled = false;
        done();
      });
    }
    replay.textContent = reset ? "Play advance" : "Replay advance";
    if (reset) {
      renderGrid(surface, false, { position: exercise.current, options: {} });
      status.textContent = "Press Play advance to watch Black’s first move.";
      return;
    }

    function select(from = null) {
      const targets = new Map();
      for (const move of exercise.legal) {
        if (move.from === from) targets.set(move.to, [move]);
      }
      renderGrid(surface, false, { position: exercise.current, options: {}, practice: { pawns: true, from, targets } });
      for (const button of surface.querySelectorAll("button")) {
        const index = Number(button.dataset.square);
        if (button.dataset.piece === "P") button.onclick = () => select(index === from ? null : index);
        else button.onclick = () => play(targets.get(index)[0]);
      }
      if (!exercise.current.epSteps) {
        status.textContent = "The opportunity expired. The pawn on d6 stays on the board.";
      } else if (from === null) {
        status.textContent = "Black moved from " + step.advance.join(" to ") + ". Select a White pawn.";
      } else {
        status.textContent = step.challenge ? "Choose a marked square." : "The red circle marks an en passant capture.";
        if (!step.challenge && !exercise.legal.some(move => move.from === from && move.enPassant)) {
          status.textContent = "Move this pawn to pass up the capture.";
        }
      }
    }

    function play(move) {
      exercise.record(move.from, move.to, "", move.captureAt);
      renderGrid(surface, false, { position: exercise.current, options: {} });
      if (move.enPassant) {
        animateSlide({ move }, surface);
        if (prefs.animations && !reducedMotion.matches) {
          const victim = tile(move.captureAt);
          victim.dataset.piece = move.capture;
          victim.classList.add("vanishing");
          victim.onanimationend = victim.onanimationcancel = () => {
            delete victim.dataset.piece;
            victim.classList.remove("vanishing");
          };
        }
        status.textContent = "En passant! White landed on " + squareName(move.to) + " and removed the pawn on " + squareName(move.captureAt) + ".";
      } else if (step.delay && exercise.cursor === 2) {
        slide(move, () => {
          const reply = exercise.choices(squareIndex("h10"), squareIndex("g10"))[0];
          exercise.record(reply.from, reply.to);
          select();
          animateSlide({ move: reply }, surface);
        });
      } else {
        animateSlide({ move }, surface);
        status.textContent = "That was a regular advance. Replay Black’s move to try again.";
      }
    }

    const advance = exercise.choices(start, end)[0];
    exercise.record(start, end);
    select();
    const arrow = document.createElement("i");
    arrow.className = "route-start advance";
    arrow.style.setProperty("--distance", exercise.current.epSteps);
    tile(start).classList.add("advance-source");
    tile(start).append(arrow);
    status.textContent = "Black advances from " + step.advance.join(" to ") + ".";
    slide(advance, () => {
      status.textContent = "Black moved from " + step.advance.join(" to ") + ". Select a White pawn.";
    });
  }

  function drawPawns(step, from = null) {
    const exercise = pawnPosition(step);
    const targets = new Map();
    for (const move of exercise.legal) {
      if (move.from === from) targets.set(move.to, [move]);
    }
    renderGrid(surface, false, { position: exercise.current, options: {}, practice: { pawns: true, from, targets } });
    compare.hidden = true;
    blocker.hidden = !step.blockers;
    blocker.textContent = blocked ? "Remove blockers" : "Add blockers";
    blocker.onclick = () => {
      blocked = !blocked;
      drawPawns(step, from);
      dialog.scrollTop = 0;
    };
    for (const button of surface.querySelectorAll("button")) {
      const index = Number(button.dataset.square);
      if (button.dataset.piece === "P") {
        button.onclick = () => drawPawns(step, from === index ? null : index);
      } else {
        button.onclick = () => {
          const [move] = targets.get(index);
          exercise.record(from, index);
          renderGrid(surface, false, { position: exercise.current, options: { lastMove: true } });
          status.textContent = (move.capture ? "Captured on " : "Advanced to ") + squareName(index) +
            ". Later advances are one square.";
        };
      }
    }
    if (from === null) {
      status.textContent = "Select a White pawn to reveal its moves.";
      return;
    }
    if (!targets.size) {
      status.textContent = "The Knight blocks the pawn on " + squareName(from) + ".";
      return;
    }
    const moves = [...targets.keys()];
    const capture = moves.find(index => targets.get(index)[0].capture);
    const arrow = document.createElement("i");
    arrow.className = "route-start " + (capture === undefined ? "advance" : "diagonal");
    if (capture === undefined) arrow.style.setProperty("--distance", (from - Math.min(...moves)) / 10);
    else if (capture > from - 10) arrow.style.transform = "rotate(135deg)";
    surface.querySelector(".selected").append(arrow);
    status.textContent = capture === undefined
      ? "Pawn on " + squareName(from) + ". Choose " + moves.sort((a, b) => b - a).map(squareName).join(", ") + "."
      : "Capture on d6 or f6, or advance to e6.";
  }

  function draw(reveal = false) {
    const step = steps[current];
    dialog.querySelector(".practice-key").hidden = draws || kingLesson || castling || Boolean(step.map);
    if (draws) {
      blocker.hidden = compare.hidden = true;
      return runDrawExercise(surface, status, drawActions, step);
    }
    if (promotion || castling || kingLesson) {
      blocker.hidden = compare.hidden = true;
      for (const button of sides.children) button.setAttribute("aria-pressed", button.dataset.promoting === side);
      if (kingLesson) return drawCheckLesson(surface, status, step, side, kingCapture);
      if (castling) return drawCastling(surface, status, examples, step, side);
      return drawPromotion(surface, status, step, side);
    }
    if (ep) return startInterception(step);
    if (pawn) return drawPawns(step);
    const start = step.immunity ? (projectedKing ? "f2" : "e5") : step.from || (step.blocker ? "f3" : "f2");
    const origin = wizard ? step.origin : step.blocker ? "e2" : "e3";
    const goal = wizard ? step.goal : step.blocker ? "b2" : "b3";
    const from = squareIndex(start);
    const cells = diagram.replace(/[a-z]/gi, ".").split("");
    const pieces = step.pieces || { [start]: "R" };
    if (step.immunity) cells[from] = "K";
    else cells[squareIndex("h1")] = "K";
    if (!Object.values(pieces).includes("k")) cells[squareIndex("h10")] = "k";
    for (const [square, piece] of Object.entries(pieces)) cells[squareIndex(square)] = piece;
    if (blocked) cells[squareIndex(origin)] = step.blocker;
    if (step.capture) cells[squareIndex(goal)] = "p";
    const exercise = new AnalysisLine({ ...initialPosition(), cells: cells.join(""), rookRights: [] });
    const position = exercise.current;
    const pieceName = pieceLessons.find(item => item.code === cells[from]).name;
    const targets = new Map();
    if (reveal) {
      for (const move of exercise.legal) {
        if (move.from === from) targets.set(move.to, [move]);
      }
    }
    const inspect = reveal && step.immunity ? squareIndex("e4") : null;
    renderGrid(surface, false, { position, options: {}, revealFrom: from, practice: { from, targets, inspect } });
    const tile = index => surface.querySelector('[data-square="' + index + '"]');
    const toggle = tile(from);
    toggle.setAttribute("aria-label", "White " + pieceName + " on " + start);
    toggle.setAttribute("aria-pressed", reveal);
    toggle.onclick = () => draw(!reveal);
    blocker.hidden = !step.blocker;
    blocker.textContent = blocked ? "Remove blocker" : "Add blocker";
    compare.hidden = !step.immunity;
    compare.textContent = projectedKing ? "Try direct capture" : "Try projection";
    status.textContent = "Select the White " + pieceName + " on " + start + " to see its moves.";
    if (!reveal) return;
    if (step.immunity) {
      const enemy = tile(inspect);
      enemy.setAttribute("aria-label", "Try capturing the Black Wizard on e4");
      status.textContent = projectedKing ? "Try reaching e4 through e3 from f2." : "Try capturing the Wizard on e4.";
      enemy.onclick = () => {
        status.textContent = projectedKing ? "Projection extends the King’s reach, but it still cannot capture the Wizard." : "Even an undefended Wizard is immune to King captures.";
      };
    } else if (blocked) {
      status.textContent = "The Knight blocks e2. Remove it to open the route to b2.";
    } else if (origin && targets.get(squareIndex(goal))?.[0].virtual) {
      tile(squareIndex(origin)).classList.add("route-start");
      status.textContent = "Follow the arrow from " + origin + " to " + goal + ".";
    } else {
      const arrow = document.createElement("i");
      arrow.className = "route-start";
      if (step.diagonal) arrow.classList.add("diagonal");
      toggle.append(arrow);
      status.textContent = "Follow the arrow from " + start + " to " + goal + ".";
    }
    for (const [index, [move]] of targets) {
      tile(index).onclick = () => {
        exercise.record(from, index);
        renderGrid(surface, false, { position: exercise.current, options: { lastMove: true } });
        if (exercise.current.result) {
          status.textContent = exercise.current.result;
          return;
        }
        const action = move.virtual ? "Projected " : "Ordinary ";
        status.textContent = action + (move.capture ? "capture on " : "move to ") + squareName(index) +
          (squareName(index) === goal ? ". Well done!" : ". Reset to try the example again.");
      };
    }
  }

  const prior = { draws: "king-capture", "king-capture": "check", check: "castling", castling: "promotion", promotion: "en-passant", "en-passant": "pawn", pawn: "wizard", wizard: "projection" }[topic];
  function show(index) {
    current = index;
    const step = steps[index];
    blocked = Boolean(step.blocker || step.blockers);
    projectedKing = false;
    dialog.querySelector("#projection-step").textContent = (index + 1) + " / " + steps.length + " · " + step.name;
    dialog.querySelector("#projection-hint").textContent = step.hint;
    previous.querySelector("span").textContent = index ? "Previous" : titles[prior] || "Infinitum Squares";
    next.querySelector("span").textContent = index === steps.length - 1 ? "Finish" : "Next";
    draw();
    dialog.scrollTop = 0;
  }
  previous.onclick = () => {
    if (current) return show(current - 1);
    if (prior) return openMechanicsLesson(prior);
    dialog.close();
    openZoneLesson();
  };
  compare.onclick = () => {
    projectedKing = !projectedKing;
    draw(true);
    dialog.scrollTop = 0;
  };
  next.onclick = () => current === steps.length - 1 ? dialog.close() : show(current + 1);
  blocker.onclick = () => {
    blocked = !blocked;
    draw(true);
    dialog.scrollTop = 0;
  };
  replay.onclick = () => show(current);
  for (const button of sides.children) button.onclick = () => {
    side = button.dataset.promoting;
    show(current);
  };
  dialog.querySelector("#projection-reset").onclick = () => {
    if (!ep) return show(current);
    startInterception(steps[current], true);
    dialog.scrollTop = 0;
  };
  dialog.onclose = () => surface.replaceChildren();
  applyBoardTheme(surface, prefs.theme);
  if (!dialog.open) dialog.showModal();
  show(0);
}

function openPieceLesson() {
  const dialog = document.querySelector("#pieces");
  const surface = dialog.querySelector("#practice-board");
  const selector = dialog.querySelector("#piece-selector");
  const pair = dialog.querySelector("#piece-pair");
  const modes = dialog.querySelector("#practice-modes");
  const status = dialog.querySelector("#practice-status");
  let current = 0, mode = "normal", position, from;
  const targets = new Map();

  function draw() {
    const pawns = pieceLessons[current].code === "P";
    const moves = from === null ? [] : legalMoves(position).filter(move => move.from === from);
    targets.clear();
    for (const move of moves) {
      const index = castleTarget(move);
      if (!targets.has(index)) targets.set(index, []);
      targets.get(index).push(move);
    }
    renderGrid(surface, false, { position, options: {}, practice: { from, targets, pawns } });
    if (from === null) {
      status.textContent = "Select a White pawn to reveal its moves.";
      return;
    }
    const name = pieceLessons.find(item => item.code === position.cells[from]).name;
    status.textContent = name + " on " + squareName(from) + ". " +
      (targets.size ? "Choose a marked square. Black stays still." : "No further moves. Reset to try again.");
  }

  function play(move) {
    // A solo exercise gives White another turn. No opposing pawn can reply en passant.
    position = { ...applyMove(position, move), side: "White", epPawn: 0, epSteps: 0 };
    from = position.cells[move.to] === "P" ? null : move.to;
    draw();
    if (pieceLessons[current].code === "K" && mode === "normal") {
      dialog.querySelector("#practice-hint").textContent = move.castle
        ? moveNotation(move) + " · King on " + squareName(move.to) + ", Rook on " + squareName(move.rookTo) + ". Reset to try another castle."
        : "The King has moved and can no longer castle. Reset to practice castling again.";
    }
  }

  function reset() {
    const lesson = pieceLessons[current];
    const { code, name } = lesson;
    const castle = code === "K" && mode === "normal";
    const pawns = code === "P";
    if (pawns && mode === "zone") mode = "normal";
    modes.querySelector('[data-mode="zone"]').hidden = pawns;
    const cells = [...diagram].map(piece => piece === "#" || (pawns && piece === "P") ? piece : ".");
    cells[squareIndex(pawns ? "a9" : castle ? "e10" : "h10")] = "k";
    if (code !== "K") cells[squareIndex("h1")] = "K";
    if (castle) cells[squareIndex("c1")] = cells[squareIndex("h1")] = "R";
    if (mode === "capture") {
      for (const square of lesson.targets) cells[squareIndex(square)] = "p";
    }
    from = pawns ? null : squareIndex(mode === "zone" ? "f2" : castle ? "f1" : "e5");
    if (from !== null) cells[from] = code;
    position = { ...initialPosition(), cells: cells.join(""), rookRights: castle ? ["c1", "h1"].map(squareIndex) : [] };
    pair.replaceChildren(lessonIcon(code), lessonIcon(code.toLowerCase()));
    dialog.querySelector("#piece-name").textContent = name;
    dialog.querySelector("#piece-value").textContent = code === "K" ? "King capture ends the game" :
      "Value= " + reviewPieceValue(code) / 100;
    dialog.querySelector("#piece-description").textContent = lesson.description;
    dialog.querySelector("#practice-hint").textContent = lesson[mode] ||
      "From f2, the " + name + " can also move from the empty squares e2, e3 and f3. Gold dots show the extra destinations.";
    if (castle) dialog.querySelector("#practice-hint").textContent += " " + castleHints[prefs.castleMethod];
    [...selector.children].forEach((button, i) => button.setAttribute("aria-pressed", i === current));
    for (const button of modes.children) button.setAttribute("aria-pressed", button.dataset.mode === mode);
    draw();
  }

  function select(index) {
    current = (index + pieceLessons.length) % pieceLessons.length;
    reset();
    dialog.scrollTop = 0;
  }
  selector.replaceChildren(...pieceLessons.map(({ code, name }, index) => {
    const button = document.createElement("button");
    button.append(lessonIcon(code), name);
    button.onclick = () => select(index);
    return button;
  }));
  surface.onclick = event => {
    const tile = event.target.closest("button[data-square]");
    if (!tile) return;
    const index = Number(tile.dataset.square);
    if (tile.hasAttribute("aria-pressed")) {
      from = from === index ? null : index;
      draw();
      surface.querySelector('[data-square="' + index + '"]').focus({ preventScroll: true });
      return;
    }
    const options = targets.get(index);
    if (options.length === 1) play(options[0]);
    else if (options.length) showMoveChoices(options, play);
  };
  modes.onclick = event => {
    if (!event.target.dataset.mode) return;
    mode = event.target.dataset.mode;
    reset();
  };
  dialog.querySelector("#practice-reset").onclick = reset;
  dialog.querySelector("#piece-previous").onclick = () => select(current - 1);
  dialog.querySelector("#piece-next").onclick = () => select(current + 1);
  dialog.onclose = () => {
    for (const el of [surface, selector, pair]) el.replaceChildren();
  };
  applyBoardTheme(surface, prefs.theme);
  select(0);
  dialog.showModal();
}

const study = document.querySelector("#study");
const studyBoard = document.querySelector("#study-board");
document.querySelector("#introduction").addEventListener("close", () => studyBoard.replaceChildren());
document.querySelector("#interactive-lessons").onclick = () => {
  study.close();
  openBoard();
};

for (const button of document.querySelectorAll("[data-open]")) {
  button.onclick = () => {
    const target = button.dataset.open;
    if (target === "analysis") return openBoard();
    if (target === "settings") return openSettings();
    if (target === "pieces") return openPieceLesson();
    if (target === "zones") return openZoneLesson();
    if (target === "projection") {
      document.querySelector("#zones").close();
      return openMechanicsLesson(button.dataset.topic || target);
    }
    if (target === "introduction") {
      applyBoardTheme(studyBoard, prefs.theme);
      renderGrid(studyBoard, false, { position: initialPosition({ wizards: true }), options: prefs });
    }
    document.getElementById(target).showModal();
  };
}

// Settings modal wiring (Board & Pieces + Gameplay, persisted in localStorage).
let draftPrefs = null;
let demoLine;
let demoFlipped = false;
const settingsContent = settingsDialog.querySelector(".settings-content");
const searchSettings = document.querySelector("#settings-search");
const searchResults = document.querySelector("#settings-results");
const themeStage = document.querySelector("#theme-stage");
const prefControls = settingsDialog.querySelectorAll("[data-pref]");
const speedChoices = settingsDialog.querySelectorAll('[name="anim-speed"]');
const previewWin = document.querySelector("#preview-win");
const previewSpeed = document.querySelector("#preview-speed");
const gallery = document.querySelector("#piece-gallery");

function appearanceChoice(container, name, values) {
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("role", "radio");
  button.setAttribute("aria-label", name);
  button.title = name;
  Object.assign(button.dataset, values);
  button.onclick = () => {
    Object.assign(draftPrefs, values);
    syncSettingsDraftUI();
  };
  container.append(button);
  return button;
}

for (const theme of boardThemes) {
  const button = appearanceChoice(boardThemesEl, theme.name, { theme: theme.id });
  const sample = document.createElement("span");
  sample.className = "theme-swatch";
  applyBoardTheme(sample, theme.id);
  button.append(sample, theme.name.split(" ")[theme.id === "green" ? 1 : 0]);
}
for (const [id, background] of Object.entries(backgrounds)) {
  const button = appearanceChoice(document.querySelector("#backgrounds"), background.name, { background: id });
  button.style.backgroundColor = background.color;
  button.textContent = background.name;
}
for (const { name, theme, background } of presets) {
  const button = appearanceChoice(document.querySelector("#presets"), name, { theme, background });
  button.style.backgroundColor = backgrounds[background].color;
  applyBoardTheme(button, theme);
  const sample = document.createElement("span");
  sample.className = "theme-preview preset-sample";
  button.append(sample, name);
}

function pieceStrip(container, pieces, columns) {
  container.replaceChildren();
  for (const [index, piece] of [...pieces].entries()) {
    const cell = document.createElement("i");
    cell.className = (Math.floor(index / columns) + index % columns) % 2 ? "dark-square" : "light-square";
    cell.dataset.piece = piece;
    container.append(cell);
  }
}

function renderDemo(move, reverse) {
  renderGrid(themePreviewEl, demoFlipped, { position: demoLine.current, options: draftPrefs });
  if (move) animateSlide({ move, reverse }, themePreviewEl, draftPrefs);
}

function previewMove() {
  const reverse = !!demoLine.cursor;
  demoLine.step("first");
  const move = demoLine.choices(squareIndex("c2"), squareIndex("c5"))[0];
  if (!reverse) demoLine.record(move.from, move.to);
  renderDemo(move, reverse);
}
document.querySelector("#preview-move").onclick = previewMove;
previewSpeed.onclick = () => {
  themeStage.scrollIntoView({ block: "center" });
  previewMove();
};
document.querySelector("#preview-flip").onclick = () => {
  demoFlipped = !demoFlipped;
  renderDemo();
};

function showResultEffect(surface, options, win) {
  surface.querySelector(".celebration")?.remove();
  surface.classList.toggle("result-motion", options.resultAnimations && !reducedMotion.matches);
  if (!options.resultAnimations || !win || options.celebration === "none" || reducedMotion.matches) return;
  const layer = document.createElement("div");
  layer.className = "celebration " + options.celebration;
  layer.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 32; i++) {
    const bit = document.createElement("i");
    bit.style.left = (i * 3 + 2) + "%";
    bit.style.animationDelay = (i * 67 % 420) + "ms";
    layer.append(bit);
  }
  surface.append(layer);
  setTimeout(() => layer.remove(), 1750);
}
previewWin.onclick = () => {
  themeStage.scrollIntoView({ block: "nearest" });
  showResultEffect(themeStage, draftPrefs, true);
};

function activateTab(tab) {
  for (const other of tab.parentElement.querySelectorAll('[role="tab"]')) {
    const selectedTab = other === tab;
    other.setAttribute("aria-selected", String(selectedTab));
    other.tabIndex = selectedTab ? 0 : -1;
    document.getElementById(other.getAttribute("aria-controls")).hidden = !selectedTab;
  }
  if (tab.dataset.settingsTab) settingsContent.scrollTop = 0;
}
for (const tab of settingsDialog.querySelectorAll('[role="tab"]')) {
  tab.onclick = () => activateTab(tab);
  tab.tabIndex = tab.getAttribute("aria-selected") === "true" ? 0 : -1;
}
settingsDialog.addEventListener("keydown", event => {
  const control = event.target.closest('button[role="radio"], button[role="tab"]');
  if (!control) return;
  const group = [...control.parentElement.children];
  const index = group.indexOf(control);
  const target = { ArrowRight: index + 1, ArrowDown: index + 1, ArrowLeft: index - 1, ArrowUp: index - 1,
    Home: 0, End: group.length - 1 }[event.key];
  if (target == null) return;
  event.preventDefault();
  const next = group[(target + group.length) % group.length];
  next.click();
  next.focus();
});

function syncSettingsDraftUI() {
  for (const group of settingsDialog.querySelectorAll('.subpanel [role="radiogroup"]')) {
    let selectedButton;
    for (const button of group.children) {
      const active = Object.entries(button.dataset).every(([key, value]) => draftPrefs[key] === value);
      button.setAttribute("aria-checked", String(active));
      button.tabIndex = -1;
      if (active) selectedButton = button;
    }
    (selectedButton || group.firstElementChild).tabIndex = 0;
  }
  themeNameEl.textContent = applyBoardTheme(themePreviewEl, draftPrefs.theme).name;
  applyBoardTheme(gallery, draftPrefs.theme);
  themeStage.style.backgroundColor = backgrounds[draftPrefs.background].color;
  themePreviewEl.classList.toggle("no-coords", !draftPrefs.showCoords);
  for (const input of prefControls) {
    if (input.type === "checkbox") input.checked = draftPrefs[input.dataset.pref];
    else input.value = draftPrefs[input.dataset.pref];
  }
  for (const radio of speedChoices) {
    radio.checked = radio.value === draftPrefs.animSpeed;
    radio.disabled = !draftPrefs.animations;
  }
  document.querySelector("#set-celebration").disabled = !draftPrefs.resultAnimations;
  previewSpeed.disabled = !draftPrefs.animations || reducedMotion.matches;
  previewWin.disabled = !draftPrefs.resultAnimations || draftPrefs.celebration === "none" || reducedMotion.matches;
  document.querySelector("#castle-method-hint").textContent = castleHints[draftPrefs.castleMethod];
  document.querySelector("#settings-save").disabled = Object.keys(defaultPrefs).every(key => prefs[key] === draftPrefs[key]);
}

reducedMotion.addEventListener("change", () => {
  if (settingsDialog.open) syncSettingsDraftUI();
});

for (const input of prefControls) {
  input.onchange = () => {
    draftPrefs[input.dataset.pref] = input.type === "checkbox" ? input.checked : input.value;
    syncSettingsDraftUI();
    if (input.dataset.pref === "lastMove") {
      if (draftPrefs.lastMove && !demoLine.cursor) previewMove();
      else renderDemo();
    }
  };
}
for (const radio of speedChoices) {
  radio.onchange = () => {
    draftPrefs.animSpeed = radio.value;
    syncSettingsDraftUI();
    if (!previewSpeed.offsetWidth) previewMove();
  };
}

function clearSettingsSearch() {
  searchSettings.value = "";
  searchResults.hidden = true;
  searchResults.replaceChildren();
}
searchSettings.oninput = () => {
  const query = searchSettings.value.trim().toLowerCase();
  searchResults.replaceChildren();
  searchResults.hidden = !query;
  if (!query) return;
  const targets = settingsDialog.querySelectorAll('[data-subtab], .toggle-text strong, .field-row > label, #anim-speed-group');
  for (const target of targets) {
    const label = target.getAttribute("aria-label") || target.textContent;
    if (!label.toLowerCase().includes(query)) continue;
    const button = document.createElement("button");
    button.textContent = label;
    button.onclick = () => {
      clearSettingsSearch();
      activateTab(document.getElementById(target.closest("section").getAttribute("aria-labelledby")));
      if (target.dataset.subtab) activateTab(target);
      const row = target.closest(".toggle-row, .field-row") || target;
      row.scrollIntoView({ block: "nearest" });
      (row.querySelector("input:enabled, select:enabled") || target).focus();
    };
    searchResults.append(button);
  }
  if (!searchResults.childElementCount) searchResults.textContent = "No matching settings";
};
searchSettings.onkeydown = event => {
  if (event.key !== "Enter") return;
  event.preventDefault(); // Don't pass Enter to a newly focused select.
  searchResults.querySelector("button")?.click();
};
settingsDialog.oncancel = event => {
  if (!searchResults.hidden) {
    event.preventDefault();
    clearSettingsSearch();
    searchSettings.focus();
  }
};
settingsDialog.querySelector(".settings-search").onfocusout = event => {
  // WebKit focuses the dialog between a result's pointerdown and click.
  if (event.relatedTarget && event.relatedTarget !== settingsDialog && !event.currentTarget.contains(event.relatedTarget)) {
    clearSettingsSearch();
  }
};
settingsDialog.addEventListener("pointerdown", event => {
  if (!event.target.closest(".settings-search")) clearSettingsSearch();
});

function openSettings() {
  settings.open = false;
  closeMoveMenu();
  draftPrefs = { ...prefs };
  demoLine = new AnalysisLine();
  demoFlipped = false;
  clearSettingsSearch();
  pieceStrip(gallery, "kqwrbnpKQWRBNP", 7);
  for (const sample of settingsDialog.querySelectorAll(".preset-sample")) pieceStrip(sample, "nNpP", 2);
  syncSettingsDraftUI();
  renderDemo();
  settingsDialog.showModal();
  settingsContent.scrollTop = 0;
}

document.querySelector("#settings-reset").onclick = () => {
  draftPrefs = { ...defaultPrefs };
  syncSettingsDraftUI();
  renderDemo();
};
document.querySelector("#settings-cancel").onclick = () => settingsDialog.close();
document.querySelector("#settings-save").onclick = () => {
  const orient = prefs.whiteAlwaysBottom !== draftPrefs.whiteAlwaysBottom;
  prefs = { ...draftPrefs };
  savePrefs();
  if (orient && human) flipped = human === "Black" && !prefs.whiteAlwaysBottom;
  applyPrefs();
  settingsDialog.close();
};
settingsDialog.onclose = () => {
  if (settingsDialog.open) return;
  draftPrefs = demoLine = null;
  for (const sample of settingsDialog.querySelectorAll(".theme-preview")) sample.replaceChildren();
  themeStage.querySelector(".celebration")?.remove();
};
applyPrefs();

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
  clearResultTimer();
  clearGameReview();
  clearPremoves();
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
