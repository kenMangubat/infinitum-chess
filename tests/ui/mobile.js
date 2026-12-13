// Optional device emulation with an existing Playwright installation. Run from the repo root.
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");
const { chromium, webkit } = require("playwright");

const sizes = [
  [320, 450], [320, 480], [320, 568], [360, 512], [360, 640], [375, 667], [390, 844], [430, 932], [412, 720],
  [540, 720], [768, 1024], [820, 720], [768, 640], [600, 600], [480, 320], [568, 260], [568, 320],
  [640, 360], [667, 375], [844, 390], [932, 430], [800, 510], [1024, 768], [1280, 720]
];

async function layouts(page, mode) {
  // Keep one board open during rotation. A fresh load misses stale WebKit grid sizes.
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const errors = await page.evaluate(async mode => {
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      const issues = [];
      const select = selector => document.querySelector(selector);
      const rect = el => el.getBoundingClientRect();
      const all = selector => [...document.querySelectorAll(selector)];
      const setup = mode === "setup";
      const panel = select(setup ? "#setup" : ".preview-controls");
      for (const el of new Set([panel, select("dialog[open]")])) {
        if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
          issues.push("overflow " + (el.id || el.className));
      }
      const controls = setup ? "#setup button, #setup label" :
        "[data-square], .board-settings summary, #preview .row button, .navigation button, " +
        "#game-actions button, #analysis-engine button, #engine-options input";
      for (const el of all(controls)) {
        const box = rect(el);
        if (!box.width) continue;
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        if (!el.contains(hit)) issues.push("covered " + (el.id || el.dataset.square || el.outerHTML.slice(0, 45)));
      }
      if (setup) return issues;
      const board = rect(select(".board"));
      if (Math.abs(board.width - board.height) > 1 || all("[data-square]").length !== 92)
        issues.push("board geometry");
      if (all("[data-piece]").length !== 30 || all("[data-piece]").some(el => {
        const piece = getComputedStyle(el, "::before");
        return piece.backgroundImage === "none" || Math.abs(parseFloat(piece.width) - rect(el).width * .96) > 1;
      })) issues.push("piece count, image or size");
      if (rect(select(".board-settings")).bottom > rect(select('[data-square="19"]')).top + 1)
        issues.push("gear overlaps the board");
      if (mode !== "settings" && rect(select("#moves")).height < 30) issues.push("move list too small");
      if (mode === "play") {
        for (const clock of all(".clock")) {
          const box = rect(clock);
          if (box.top < -1 || box.bottom > innerHeight + 1 || clock.scrollWidth > clock.clientWidth + 1)
            issues.push("clock clipped");
        }
      } else {
        const arrows = select(".board-arrows");
        if (arrows.querySelectorAll("polygon").length !== 5 ||
            Math.abs(arrows.viewBox.baseVal.width - board.width) > 1 ||
            Math.abs(arrows.viewBox.baseVal.height - board.height) > 1) issues.push("analysis arrows");
      }
      return issues;
    }, mode);
    assert.deepEqual(errors, [], mode + " " + width + "x" + height + " " + errors.join(", "));
  }
}

async function test(browser) {
  const page = await browser.newPage({
    viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true,
    deviceScaleFactor: 2, reducedMotion: "reduce"
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  const tap = selector => page.locator(selector).tap();
  const close = '#preview button[aria-label="Close"]';
  const pawn = '[data-square="64"]';
  const destination = '[data-square="54"]';
  const rotate = () => page.setViewportSize({ width: 360, height: 640 });
  await page.goto(pathToFileURL(resolve(__dirname, "../../index.html")).href);
  await tap("[data-open=analysis]");
  await page.waitForSelector(".board-arrows polygon");
  assert.equal(await page.locator('[data-square="15"][data-piece="w"], [data-square="85"][data-piece="W"]').count(), 2);
  await tap("#engine-settings");
  for (const [selector, value] of [["#search-time", 4], ["#threads", 2], ["#multi-lines", 5]]) {
    await page.locator(selector).evaluate((el, value) => {
      el.value = value;
      el.dispatchEvent(new Event("input"));
      el.dispatchEvent(new Event("change"));
    }, value);
  }
  await page.waitForFunction(() => document.querySelectorAll(".board-arrows polygon").length === 5);
  await layouts(page, "settings");
  await tap("#engine-settings");
  await layouts(page, "analysis");
  await rotate();
  await tap(pawn);
  await tap(".board-settings summary");
  await tap("[data-flip]");
  await tap(destination + ".target");
  await page.waitForSelector(destination + '[data-piece="P"]');
  await tap("[data-step=previous]");
  await page.waitForSelector(pawn + '[data-piece="P"]');
  await tap("[data-step=next]");
  await page.waitForSelector(".board-arrows polygon");
  await tap("#engine-toggle");
  await page.waitForSelector(".board-arrows polygon", { state: "detached" });
  await tap(".board-settings summary");
  await tap('[data-formation="analysis"]');
  await page.waitForSelector("#reset-warning");
  await page.selectOption("#first-move", "Black");
  await tap("#include-wizards");
  await tap("#use-formation");
  assert.equal(await page.locator("[data-piece]").count(), 28);
  assert.equal(await page.locator("#moves button").count(), 0);
  const square = n => '[data-square="' + n + '"]';
  for (const n of [23,43,87,77,43,53,82,52]) await tap(square(n));
  assert.equal(await page.locator("#moves .turn-row").first().locator("button").getAttribute("aria-label"), "1. Black d6");
  await tap(square(53));
  await tap(square(62) + ".capture");
  assert.equal(await page.locator(square(52)).getAttribute("data-piece"), null);
  assert.equal(await page.locator(square(62)).getAttribute("data-piece"), "p");
  await tap("[data-step=previous]");
  assert.equal(await page.locator(square(52)).getAttribute("data-piece"), "P");

  // Exercise the actual choice dialog on a square shared by two projections.
  await page.evaluate(() => {
    const pos = initialPosition({ first: "Black" });
    const cells = pos.cells.replace(/[a-z]/gi, ".").split("");
    Object.assign(cells, { 5:"k", 44:"r", 84:"B", 85:"N", 95:"K" });
    line = new AnalysisLine({ ...pos, cells: cells.join("") });
    renderMoves();
    refreshLine();
  });
  await tap(square(44));
  await tap(square(74) + ".capture");
  await tap('#choices button:has-text("Knight on f2")');
  assert.equal(await page.locator(square(85)).getAttribute("data-piece"), null);
  assert.equal(await page.locator(square(84)).getAttribute("data-piece"), "B");
  assert.match(await page.locator("#moves [aria-current]").textContent(), /Rxe3@f2/);
  await tap(close);
  await tap("[data-open=setup]");
  await layouts(page, "setup");
  await rotate();
  await tap("#bot-start");
  await layouts(page, "play");
  await rotate();
  await tap(pawn);
  await tap(destination);
  await page.waitForFunction(() => document.querySelectorAll("#moves [data-node]").length === 2);
  await tap("#resign");
  await tap("#keep-playing");
  await tap("#offer-draw");
  await tap("#confirm-action");
  await page.waitForSelector("#game-actions", { state: "hidden" });
  await tap(close);
  await tap("[data-open=setup]");
  await tap('[data-formation="play"]');
  assert.equal(await page.locator("#first-move").inputValue(), "White");
  assert.ok(await page.locator("#include-wizards").isChecked());
  await page.selectOption("#first-move", "Black");
  await tap("#include-wizards");
  await tap("#use-formation");
  await tap("#bot-start");
  await page.waitForSelector('#moves button[aria-label^="1. Black"]');
  assert.equal(await page.locator("[data-piece]").count(), 28);
  await page.waitForSelector('[data-clock="White"].active');
  await tap(close);
  await tap("#confirm-action");
  await page.waitForSelector("[data-open=analysis]");
  assert.deepEqual(errors, []);
}

(async () => {
  for (const engine of [webkit, chromium]) {
    const options = engine === chromium && process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
    const browser = await engine.launch(options);
    try {
      await test(browser);
      console.log(engine.name() + " passed touch interactions and " + sizes.length + " viewport sizes");
    } finally {
      await browser.close();
    }
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
