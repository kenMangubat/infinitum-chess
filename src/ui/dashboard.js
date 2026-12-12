const board = document.querySelector(".board");
const preview = document.querySelector("#preview");
const setup = document.querySelector("#setup");
let flipped = false;

function renderTile(x, y) {
  const tile = document.createElement("i");
  const piece = referenceBoard.rows[y][x];
  if (piece === "#") return tile;

  const square = "abcdefghij"[x] + (10 - y);
  tile.className = (x + y) % 2 ? "light-square" : "dark-square";
  if (referenceBoard.zones.has(square)) tile.classList.add("zone");
  if (piece !== ".") tile.dataset.piece = piece;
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
  board.setAttribute("aria-label", "Chess Infinitum reference position, " + (black ? "Black" : "White") + " at bottom");
}
showPosition(false);

for (const button of document.querySelectorAll("[data-flip]")) {
  button.onclick = () => showPosition(!flipped);
}
for (const dialog of document.querySelectorAll("dialog[aria-labelledby]")) {
  const close = document.createElement("button");
  close.setAttribute("aria-label", "Close");
  close.innerHTML = '<svg><use href="#close"/></svg>';
  close.onclick = () => dialog.close();
  dialog.querySelector(".row").append(close);
}
function openPreview(analysis) {
  preview.classList.toggle("analysis", analysis);
  document.querySelector("#preview-title").textContent = analysis ? "Analysis Board" : "Starting position";
  preview.showModal();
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
  showPosition(setup.querySelector(":checked").value === "black");
  setup.close();
  openPreview(false);
};
