const boards = document.querySelectorAll(".board");
const preview = document.querySelector("#preview");
const setup = document.querySelector("#setup");
let flipped = false;

// Slice the static reference image so pieces stay upright in either orientation.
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
      const tile = document.createElement("i");
      tile.style.setProperty("--tile", (100 * x / 9) + "% " + (100 * y / 9) + "%");
      tiles.append(tile);
    }
  }
  label("");
  for (const file of black ? "jihgfedcba" : "abcdefghij") label(file);
  for (const board of boards) {
    board.replaceChildren(tiles.cloneNode(true));
    board.setAttribute("aria-label", "Chess Infinitum reference position, " + (black ? "Black" : "White") + " at bottom");
  }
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
for (const button of document.querySelectorAll("[data-open]")) {
  button.onclick = () => {
    const target = button.dataset.open;
    const analysis = target === "analysis";
    preview.classList.toggle("analysis", analysis);
    document.querySelector("#preview-title").textContent = analysis ? "Analysis Board" : "Starting position";
    if (target === "setup") {
      setup.querySelector(flipped ? '[value="black"]' : '[value="white"]').checked = true;
    }
    (analysis ? preview : document.getElementById(target)).showModal();
  };
}
document.querySelector("#apply").onclick = () => {
  showPosition(setup.querySelector(":checked").value === "black");
  setup.close();
  document.querySelector('[data-open="preview"]').click();
};

const theme = document.querySelector("#theme");
theme.onclick = () => {
  const light = document.documentElement.classList.toggle("light");
  theme.querySelector("use").setAttribute("href", light ? "#moon" : "#sun");
  theme.title = light ? "Switch to dark theme" : "Switch to light theme";
  theme.setAttribute("aria-label", theme.title);
};
