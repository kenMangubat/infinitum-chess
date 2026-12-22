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
      const dialog = mode === "setup" || mode === "game-result";
      const panel = select(dialog ? "#" + mode : ".preview-controls");
      for (const el of new Set([panel, select("dialog[open]")])) {
        if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
          issues.push("overflow " + (el.id || el.className));
      }
      const controls = dialog ? "#" + mode + " button, #" + mode + " label" :
        "[data-square], .board-settings summary, #preview .row button, .navigation button, " +
        "#game-actions button, #analysis-engine button, #engine-options input";
      for (const el of all(controls)) {
        const box = rect(el);
        if (!box.width) continue;
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        if (!el.contains(hit)) issues.push("covered " + (el.id || el.dataset.square || el.outerHTML.slice(0, 45)));
      }
      if (dialog) return issues;
      const board = rect(select(".board"));
      if (Math.abs(board.width - board.height) > 1 || all("[data-square]").length !== 92)
        issues.push("board geometry");
      if (all("[data-piece]").length !== 30 || all("[data-piece]").some(el => {
        const piece = getComputedStyle(el, "::before");
        return piece.backgroundImage === "none" || Math.abs(parseFloat(piece.width) - rect(el).width * .96) > 1;
      })) issues.push("piece count, image or size");
      if (rect(select(".board-settings")).bottom > rect(select('[data-square="19"]')).top + 1)
        issues.push("gear overlaps the board");
      const compactPlay = mode === "play" && (innerHeight >= innerWidth || innerWidth <= 459);
      if (mode !== "settings" && !compactPlay && rect(select("#moves")).height < 30) issues.push("move list too small");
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

async function testSettings(page) {
  const tap = selector => page.locator(selector).tap();
  const toggle = selector => tap(selector + " + .switch");
  await tap(".dash-settings");
  assert.equal(await page.locator("#theme-preview [data-square]").count(), 92);
  assert.equal(await page.locator("#theme-preview .zone").count(), 8);
  assert.equal(await page.locator("#theme-preview [data-piece]").count(), 30);
  await tap('#board-themes [data-theme="green"]');
  assert.equal(await page.locator("#theme-name").textContent(), "Tournament Green");
  await tap("#preview-flip");
  assert.equal(await page.locator("#theme-preview span").first().textContent(), "1");
  await tap("#preview-move");
  await page.waitForSelector('#theme-preview [data-square="52"][data-piece="P"]');
  await tap("#sub-pieces");
  assert.equal(await page.locator("#piece-gallery [data-piece]").count(), 14);
  await tap("#sub-background");
  await tap('#backgrounds [data-background="midnight"]');
  await tap("#settings-cancel");
  assert.equal(await page.evaluate(() => prefs.theme), "infinitum");
  await tap(".dash-settings");
  await tap("#sub-presets");
  await tap('#presets [data-theme="walnut"]');
  await toggle("#set-coords");
  await toggle("#set-last-move");
  assert.ok(await page.isDisabled("#preview-speed") && await page.isDisabled("#preview-win"));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await tap('label:has(input[value="natural"])');
  // Turning on last-move highlights already played c2–c5. Preview now animates the return.
  await page.waitForSelector('#theme-preview .last-move[data-square="52"][data-piece="P"]');
  await tap("#preview-speed");
  await page.waitForSelector('#theme-preview [data-square="82"][data-piece="P"]');
  assert.ok(await page.locator("#theme-stage").evaluate(el => {
    const rect = el.getBoundingClientRect();
    const area = el.closest(".settings-content").getBoundingClientRect();
    return rect.top >= area.top && rect.bottom <= area.bottom;
  }));
  await page.selectOption("#set-celebration", "confetti");
  await tap("#preview-win");
  await page.waitForSelector("#theme-stage .celebration.confetti");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => reducedMotion.matches);
  await page.locator("#settings-search").fill("legal");
  await tap("#settings-results button");
  await toggle("#set-show-legal");
  await page.selectOption("#set-castle-method", "rook");
  await tap("#settings-save");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("infinitum-settings")));
  assert.equal(saved.theme, "walnut");
  assert.equal(saved.background, "cocoa");
  assert.equal(saved.animSpeed, "natural");
  assert.equal(saved.celebration, "confetti");
  assert.equal(saved.castleMethod, "rook");
  assert.ok(!saved.showCoords && !saved.showLegal && saved.lastMove);
  await page.reload();
  await tap("[data-open=analysis]");
  await page.waitForSelector(".board.no-coords");
  assert.equal(await page.evaluate(() => getComputedStyle(preview).backgroundColor), "rgb(53, 37, 31)");
  await tap('.board [data-square="64"]');
  assert.equal(await page.locator(".board .target").count(), 0);
  await tap('.board [data-square="54"]');
  assert.equal(await page.locator(".board .last-move").count(), 2);
  await tap(".board-settings summary");
  await tap('.board-settings [data-open="settings"]');
  await tap("#preview-move");
  await tap("#settings-reset");
  await tap("#settings-save");
  assert.equal(await page.locator(".board.no-coords, .board .last-move").count(), 0);
  assert.equal(await page.locator("#moves [aria-current]").textContent(), "e5");
  await tap('#preview button[aria-label="Close"]');
}

async function testPieceLessons(page) {
  const lesson = page.locator("#pieces");
  const board = lesson.locator("#practice-board");
  const pieces = lesson.locator("#piece-selector button");
  const play = square => board.locator('[data-square="' + square + '"]').click();
  const mode = name => lesson.locator('[data-mode="' + name + '"]').click();
  await page.locator('[data-open="pieces"]').click();
  assert.equal(await pieces.count(), 7);
  for (const [i, code] of [..."PNBRQKW"].entries()) {
    await pieces.nth(i).click();
    assert.deepEqual(await lesson.locator("#piece-pair i").evaluateAll(items => items.map(el => el.dataset.piece)),
      [code, code.toLowerCase()]);
    await mode("normal");
    assert.equal(await board.locator("[data-square]").count(), 92);
    if (code === "P") {
      assert.equal(await board.locator('[data-piece="P"]').count(), 6);
      assert.equal(await board.locator(".target, .selected").count(), 0);
      assert.equal(await lesson.locator('[data-mode="zone"]').isVisible(), false);
      for (const [start, expected] of [["c2", ["c3","c4","c5"]], ["d3", ["d4","d5"]],
        ["e4", ["e5"]], ["f4", ["f5"]], ["g3", ["g4","g5"]], ["h2", ["h3","h4","h5"]]]) {
        await board.getByRole("button", { name: "White pawn on " + start }).click();
        assert.deepEqual(await board.locator(".target").evaluateAll(tiles =>
          tiles.map(tile => squareName(Number(tile.dataset.square))).sort()), expected);
      }
      await play(87);
      assert.equal(await board.locator(".target, .selected").count(), 0);
    } else assert.ok(await board.locator("button.target").count());
    await mode("capture");
    if (code === "P") {
      assert.equal(await board.locator(".target, .capture").count(), 0);
      await play(64);
    }
    if (code === "K") {
      assert.equal(await board.locator('[data-piece="w" i]').count(), 0);
      assert.equal(await board.locator('.capture[data-square="43"][data-piece="p"]').count(), 1);
    }
    const victims = board.locator('[data-piece="p"]');
    const before = await victims.count();
    await board.locator(".capture").first().click();
    assert.equal(await victims.count(), before - 1);
    await lesson.locator("#practice-reset").click();
    assert.equal(await victims.count(), before);
    if (code !== "P") {
      await mode("zone");
      const extra = board.locator("button.projected");
      assert.ok(await extra.count());
      const dest = await extra.first().getAttribute("data-square");
      await extra.first().click();
      assert.equal(await board.locator(".selected").getAttribute("data-square"), dest);
    }
  }
  await lesson.locator("#piece-previous").click();
  await mode("normal");
  const originalMethod = await page.evaluate(() => prefs.castleMethod);
  for (const [method, targets] of [["rook", [97, 92, 93]], ["king", [96, 93, 94]]]) {
    await page.evaluate(value => { prefs.castleMethod = value; }, method);
    for (const [i, [king, rook]] of [[96, 95], [93, 94], [94, 95]].entries()) {
      await lesson.locator("#practice-reset").click();
      assert.equal(await board.locator(".castle-target").count(), 3);
      await play(targets[i]);
      if (method === "king" && i !== 1) await page.locator('#choices [aria-label^="Castle "]').click();
      assert.equal(await board.locator('[data-square="' + king + '"]').getAttribute("data-piece"), "K");
      assert.equal(await board.locator('[data-square="' + rook + '"]').getAttribute("data-piece"), "R");
      assert.equal(await board.locator(".castle-target").count(), 0);
    }
    await lesson.locator("#practice-reset").click();
    await play(96);
    if (method === "king") await page.locator('#choices [aria-label^="King move"]').click();
    assert.equal(await board.locator('[data-square="97"]').getAttribute("data-piece"), "R");
    await play(95);
    assert.equal(await board.locator(".castle-target").count(), 0);
  }
  await page.evaluate(value => { prefs.castleMethod = value; }, originalMethod);
  await pieces.first().click();
  let pawn = 82;
  for (const square of [52, 42, 32, 22, 12, 2]) {
    await play(pawn);
    await play(square);
    pawn = square;
  }
  await page.locator('#choices [aria-label="Promote to Knight"]').click();
  assert.equal(await board.locator(".selected").getAttribute("data-piece"), "N");
  await lesson.locator("#piece-next").click();
  assert.equal(await lesson.locator("#piece-name").innerText(), "Knight");
  await lesson.locator(".row button").click();
  await page.waitForSelector("#practice-board:empty", { state: "attached" });
}

async function testDashboard(browser) {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  await page.goto(pathToFileURL(resolve(__dirname, "../../index.html")).href);
  const modes = page.locator(".modes button:visible");
  for (const [width, height] of [[761, 521], [1024, 768], [1366, 620], [1366, 685], [1672, 941]]) {
    await page.setViewportSize({ width, height });
    assert.equal(await modes.count(), 4);
    assert.equal(await modes.nth(2).isEnabled(), true);
    assert.equal(await modes.nth(3).isDisabled(), true);
    assert.match(await modes.nth(2).innerText(), /Study/);
    assert.match(await modes.nth(3).innerText(), /Multiplayer\s+Coming soon/);
    const menu = await page.locator(".modes").boundingBox();
    const hero = await page.locator(".hero").boundingBox();
    assert.ok(menu.x + menu.width < hero.x && menu.y + menu.height <= height);
    const frame = await page.locator(".hero-frame").boundingBox();
    const logo = await page.locator(".stacked-brand").boundingBox();
    for (const box of [logo, menu]) {
      assert.ok(Math.abs(box.x + box.width / 2 - frame.x / 2) < 1, "Sidebar alignment");
    }
    assert.ok(logo.y >= 0 && logo.y + logo.height < menu.y);
    assert.ok(await modes.evaluateAll(buttons => buttons.every(button =>
      button.scrollHeight <= button.clientHeight + 1 && button.scrollWidth <= button.clientWidth + 1
    )), "Sidebar content fits each button");
    assert.equal(frame.y, 0);
    assert.equal(frame.height, height);
    assert.equal(frame.x + frame.width, width);
  }
  const highlights = () => modes.evaluateAll(buttons =>
    buttons.map(button => getComputedStyle(button).backgroundImage !== "none"));
  assert.deepEqual(await highlights(), [false, false, false, false]);
  for (const index of [0, 1, 2]) {
    await modes.nth(index).hover();
    assert.deepEqual(await highlights(), [index === 0, index === 1, index === 2, false]);
    await page.mouse.move(800, 400);
    assert.deepEqual(await highlights(), [false, false, false, false]);
  }
  for (const [control, dialog] of [["study", "study"], ["settings", "settings"], ["setup", "setup"], ["analysis", "preview"]]) {
    await page.click(`main [data-open="${control}"]`);
    await page.waitForSelector(`#${dialog}[open]`);
    await page.keyboard.press("Escape");
    await page.waitForSelector(`#${dialog}[open]`, { state: "detached" });
  }
  await page.close();
}

async function testHeldPawn(browser) {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(resolve(__dirname, "../../index.html")).href);
  await page.click("[data-open=setup]");
  await page.click(".side-option:has([value=black])");
  await page.click("#bot-start");
  const pawn = '.board [data-square="34"]';
  const destination = '.board [data-square="44"]';
  // The bot must finish its turn before the player releases a held pawn.
  const box = await page.locator(pawn).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - box.height);
  assert.ok(await page.locator(destination + ".premove-target").count());
  await page.waitForSelector('[data-clock="Black"].active', { timeout: 5000 });
  assert.ok(await page.locator(pawn + ".dragging").count());
  assert.ok(await page.locator(destination + ".target").count());
  await page.mouse.up();
  assert.equal(await page.locator(destination).getAttribute('data-piece'), 'p');
  assert.equal(await page.locator(".dragging").count(), 0);
  await page.close();
}

async function testReviewNavigation(browser) {
  const page = await browser.newPage({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true });
  const tap = selector => page.locator(selector).tap();
  await page.goto(pathToFileURL(resolve(__dirname, "../../index.html")).href);
  await tap("[data-open=setup]");
  await tap("#bot-start");
  await tap('.board [data-square="64"]');
  await tap('.board [data-square="54"]');
  await page.waitForFunction(() => document.querySelectorAll("#moves [data-node]").length === 2);
  await tap("#resign");
  await tap("#confirm-action");
  await tap("#analyze-game");
  await page.waitForSelector("#review-summary");
  for (const [width, height] of [[360, 640], [390, 844], [640, 360]]) {
    await page.setViewportSize({ width, height });
    for (const step of ["previous", "next"]) {
      // A locator tap would scroll the button into view and mask the regression.
      const { x, y, visible } = await page.evaluate(step => {
        const button = document.querySelector('[data-step="' + step + '"]');
        const rect = button.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        return { x, y, visible: rect.height >= 44 && rect.bottom <= innerHeight &&
          button.contains(document.elementFromPoint(x, y)) };
      }, step);
      assert.ok(visible, width + "x" + height + " " + step + " needs scrolling");
      await page.touchscreen.tap(x, y);
      assert.equal(await page.locator("[data-step=next]").isDisabled(), step === "next");
    }
  }
  await page.close();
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
  const expectSound = async cue => {
    assert.equal(await page.evaluate(() => gameAudio.src.split("/").pop()), cue + ".wav");
    await page.waitForFunction(() => gameAudio.ended || gameAudio.error);
    assert.equal(await page.evaluate(() => gameAudio.error?.message), undefined);
  };
  const close = '#preview button[aria-label="Close"]';
  const pawn = '[data-square="64"]';
  const destination = '[data-square="54"]';
  const rotate = () => page.setViewportSize({ width: 360, height: 640 });
  await page.goto(pathToFileURL(resolve(__dirname, "../../index.html")).href);
  for (const [width, height] of [[320, 450], [390, 844], [568, 260], [844, 390], [1024, 768], [375, 667]]) {
    await page.setViewportSize({ width, height });
    const nav = page.locator(".modes");
    const bar = await nav.boundingBox();
    assert.ok(bar.x > 0 && bar.x + bar.width < width && bar.y > height / 2 && bar.y + bar.height < height);
    const items = await nav.locator(":scope > *").evaluateAll(elements => elements.map(el => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x, label: el.innerText.trim().split(/\s/)[0],
        tappable: width >= 44 && height >= 44 && el.contains(document.elementFromPoint(x + width / 2, y + height / 2)) };
    }));
    assert.deepEqual(items.sort((a, b) => a.x - b.x).map(item => item.label),
      ["Home", "Play", "Study", "Analysis", "Multiplayer"]);
    assert.ok(items.every(item => item.tappable));
    assert.equal(await nav.locator("button:disabled").count(), 1);
    assert.equal(await nav.locator("small").innerText(), "Coming soon");
    assert.equal(await page.locator(".brand").isVisible(), true);
  }
  await tap('.modes [aria-current="page"]');
  assert.equal(await page.locator("dialog[open]").count(), 0);
  await tap('[data-open="study"]');
  const sections = page.locator("#study[open] > button");
  assert.deepEqual(await sections.locator("strong").allTextContents(),
    ["Getting Started", "Learn the Pieces", "Rules & Mechanics", "Interactive Lessons"]);
  assert.equal(await sections.locator("svg:visible").count(), 4);
  assert.equal(await page.locator("#study > button:disabled").count(), 0);
  await tap('[data-open="mechanics"]');
  const topics = page.locator("#mechanics[open] > button");
  assert.equal(await page.locator("#mechanics > button:disabled").count(), 0);
  assert.deepEqual(await topics.locator("strong").allTextContents(), [
    "Infinitum Squares", "Projection Mechanics", "Wizard Mechanics", "Pawn Rules", "En Passant",
    "Pawn Promotion", "Castling", "Check and Checkmate", "King Capture", "Draw Conditions"
  ]);
  assert.equal(await topics.locator("svg").count(), 10);
  await tap('[data-open="zones"]');
  const zoneBoard = page.locator("#zone-board");
  assert.equal(await zoneBoard.locator("[data-square]").count(), 92);
  assert.equal(await zoneBoard.locator(".zone-highlight").count(), 8);
  assert.equal(await page.locator("#zone-pieces [data-piece]").count(), 7);
  for (const [side, squares] of [["White", ["e2", "e3", "f2", "f3"]], ["Black", ["e8", "e9", "f8", "f9"]]]) {
    await tap('[data-zone="' + side + '"]');
    assert.deepEqual(await zoneBoard.locator(".zone-highlight").evaluateAll(tiles =>
      tiles.map(tile => squareName(Number(tile.dataset.square))).sort()), squares);
  }
  for (const square of ["e5", "f2", "f9"]) {
    await tap('[data-rook="' + square + '"]');
    assert.equal(await zoneBoard.locator(".target").count(), 0);
    await tap("#zone-board button");
    assert.ok(await zoneBoard.locator(".target:not(.projected)").count());
    assert.equal(await zoneBoard.locator(".projected").count() > 0, square === "f2");
    await tap("#zone-board button");
    assert.equal(await zoneBoard.locator(".target").count(), 0);
  }
  await tap('[data-zone="both"]');
  assert.equal(await zoneBoard.locator("[data-piece]").count(), 0);
  await tap('#zones [data-open="projection"]');
  await page.waitForSelector("#zone-board:empty", { state: "attached" });
  const projection = page.locator("#projection-board");
  const revealRook = () => tap('#projection-board button[data-piece="R"]');
  await revealRook();
  assert.equal(await projection.locator('[data-square="74"].route-start').count(), 1);
  assert.equal(await projection.locator('[data-square="71"].projected').count(), 1);
  const guide = await projection.locator(".route-start").evaluate(tile => {
    const arrow = getComputedStyle(tile, "::before");
    return [arrow.clipPath.startsWith("polygon("), arrow.pointerEvents];
  });
  assert.deepEqual(guide, [true, "none"]);
  for (const knight of ["N", "n"]) {
    await tap("#projection-next");
    await revealRook();
    assert.equal(await projection.locator('[data-square="84"]').getAttribute("data-piece"), knight);
    assert.equal(await projection.locator(".capture").count(), knight === "n" ? 1 : 0);
    assert.equal(await projection.locator('[data-square="81"].target').count(), 0);
    await tap("#projection-blocker");
    assert.equal(await projection.locator('[data-square="81"].projected').count(), 1);
    await tap("#projection-blocker");
    assert.equal(await projection.locator(".route-start").count(), 0);
  }
  await tap("#projection-next");
  await revealRook();
  await tap("#projection-board .projected.capture");
  assert.equal(await projection.locator('[data-square="71"]').getAttribute("data-piece"), "R");
  await tap("#projection-reset");
  assert.equal(await projection.locator('[data-square="71"]').getAttribute("data-piece"), "p");
  await tap("#projection-next");
  await revealRook();
  assert.equal(await projection.locator('[data-square="41"].target').count(), 0);
  await tap('#projection-board [data-square="71"]');
  assert.equal(await projection.locator("button").count(), 0);
  await tap("#projection-next");
  await tap('#mechanics [data-open="projection"]:not([data-topic])');
  await tap("#projection-previous");
  await tap("#zones .row button");
  await page.waitForSelector("#zone-board:empty", { state: "attached" });
  await tap('[data-topic="wizard"]');
  const selectPiece = () => tap("#projection-board button.selected");
  const feedback = () => page.locator("#projection-status").textContent();
  await selectPiece();
  assert.equal(await projection.locator('[data-square="57"].target').count(), 0);
  await tap('#projection-board [data-square="51"]');
  assert.equal(await projection.locator('[data-square="51"]').getAttribute("data-piece"), "W");
  await tap("#projection-next");
  await selectPiece();
  for (const king of [54, 85]) {
    if (king === 85) await tap("#wizard-compare");
    assert.equal(await projection.locator(".capture").count(), 0);
    await tap('#projection-board [data-piece="w"]');
    assert.match(await feedback(), king === 54 ? /undefended/ : /Projection/);
    assert.equal(await projection.locator('[data-piece="K"]').getAttribute("data-square"), String(king));
  }
  await tap("#projection-next");
  await selectPiece();
  await tap("#projection-board .capture");
  assert.equal(await projection.locator('[data-square="51"]').getAttribute("data-piece"), "R");
  await tap("#projection-next");
  await selectPiece();
  await tap('#projection-board [data-square="71"].projected');
  assert.match(await feedback(), /Projected move to b3/);
  await tap("#projection-next");
  await selectPiece();
  await tap('#projection-board [data-square="12"]');
  assert.match(await feedback(), /White wins .* Checkmate/);
  await tap("#projection-reset");
  assert.equal(await projection.locator('[data-square="23"]').getAttribute("data-piece"), "W");
  await tap("#projection-next");
  await tap('[data-topic="pawn"]');
  const tapPawnSquare = index => tap('#projection-board button[data-square="' + index + '"]');
  const pawnMoves = () => projection.locator(".target, .capture").evaluateAll(tiles =>
    tiles.map(tile => Number(tile.dataset.square)));
  assert.equal(await projection.locator('button[data-piece="P"]').count(), 6);
  assert.deepEqual(await pawnMoves(), []);
  for (const [from, count] of [[82, 3], [73, 2], [64, 1], [65, 1], [76, 2], [87, 3]]) {
    await tapPawnSquare(from);
    assert.deepEqual(await pawnMoves(), Array.from({ length: count }, (_, i) => from - 10 * (count - i)));
    assert.equal(await projection.locator(".route-start").count(), 1);
  }
  await tapPawnSquare(57);
  assert.equal(await projection.locator('[data-square="57"]').getAttribute("data-piece"), "P");
  await tap("#projection-next");
  await tapPawnSquare(72);
  assert.deepEqual(await pawnMoves(), [62]);
  await tap("#projection-next");
  for (const destination of [43, 45]) {
    await tapPawnSquare(54);
    assert.deepEqual(await pawnMoves(), [43, 44, 45]);
    assert.equal(await projection.locator(".capture").count(), 2);
    await tapPawnSquare(destination);
    assert.match(await feedback(), /Captured/);
    await tap("#projection-reset");
  }
  await tap("#projection-next");
  for (const from of [82, 87]) {
    await tapPawnSquare(from);
    assert.deepEqual(await pawnMoves(), []);
    await tap("#projection-blocker");
    assert.equal((await pawnMoves()).length, 3);
    await tap("#projection-blocker");
  }
  await tap("#projection-next");
  await tapPawnSquare(24);
  assert.deepEqual(await pawnMoves(), [14]);
  assert.equal(await projection.locator(".projected").count(), 0);
  await tapPawnSquare(14);
  await tap("#projection-next");
  await tap('[data-topic="en-passant"]');
  const intercept = async (from, to, victim) => {
    await tapPawnSquare(from);
    const destination = projection.locator('[data-square="' + to + '"].capture');
    assert.equal(await destination.getAttribute("data-piece"), null);
    await destination.tap();
    await projection.locator('[data-square="' + victim + '"][data-piece]').waitFor({ state: "detached" });
    assert.equal(await projection.locator('[data-square="' + to + '"]').getAttribute("data-piece"), "P");
    assert.match(await feedback(), /En passant!/);
  };
  await tap("#projection-reset");
  assert.equal(await projection.locator('[data-square="17"]').getAttribute("data-piece"), "p");
  await tap("#ep-replay");
  await intercept(36, 27, 37);
  await tap("#projection-next");
  await intercept(44, 33, 43);
  await tap("#projection-next");
  await intercept(33, 22, 42);
  await tap("#ep-replay");
  await intercept(43, 32, 42);
  await tap("#projection-next");
  await tapPawnSquare(44);
  assert.equal(await projection.locator(".capture").count(), 1);
  await tapPawnSquare(61);
  await tapPawnSquare(51);
  await tapPawnSquare(44);
  assert.equal(await projection.locator(".capture").count(), 0);
  assert.match(await feedback(), /expired/);
  await tap("#projection-next");
  await intercept(46, 37, 47);
  await tap("#projection-next");
  await tap('[data-topic="promotion"]');
  const promotePawn = async (to, piece) => {
    await selectPiece();
    await tapPawnSquare(to);
    assert.deepEqual(await page.locator("#choices .choice-label").allTextContents(), ["Queen", "Rook", "Bishop", "Knight"]);
    await tap('#choices [data-piece="' + piece + '"]');
    assert.equal(await projection.locator('[data-square="' + to + '"]').getAttribute("data-piece"), piece);
  };
  await promotePawn(4, "Q");
  await tap("#projection-next");
  const marked = () => projection.locator(".promotion-square").evaluateAll(nodes =>
    nodes.map(node => Number(node.dataset.square)).sort((a, b) => a - b));
  assert.deepEqual(await marked(), [2, 3, 4, 5, 6, 7, 10, 11, 18, 19]);
  await tap('[data-promoting="Black"]');
  assert.deepEqual(await marked(), [80, 81, 88, 89, 92, 93, 94, 95, 96, 97]);
  await tap("#projection-next");
  for (const piece of ["q", "r", "b", "n"]) {
    await promotePawn(95, piece);
    await selectPiece();
    await projection.locator(".target").first().tap();
    assert.match(await feedback(), /moved to/);
    await tap("#projection-reset");
  }
  await tap("#projection-next");
  await promotePawn(81, "n");
  await tap('[data-promoting="White"]');
  await promotePawn(11, "B");
  await tap("#projection-next");
  await selectPiece();
  await tapPawnSquare(12);
  assert.match(await feedback(), /not the last square/);
  await tap("#projection-reset");
  await promotePawn(11, "R");
  await tap("#projection-next");
  await tap('[data-topic="castling"]');
  const castleTargets = () => projection.locator(".castle-target").evaluateAll(tiles =>
    tiles.map(tile => Number(tile.dataset.square)).sort((a, b) => a - b));
  const castleExamples = page.locator("#castle-examples button");
  for (const black of [false, true]) {
    const base = black ? 0 : 90;
    if (black) await tap('[data-promoting="Black"]');
    await tapPawnSquare(base + 5);
    assert.deepEqual(await castleTargets(), [base + 2, base + 3, base + 7]);
    for (const [click, king, rook] of [[7, 6, 5], [2, 3, 4], [3, 4, 5]]) {
      await tap("#projection-next");
      assert.deepEqual(await castleTargets(), []);
      assert.equal(await projection.locator("button").count(), 1);
      await tapPawnSquare(base + 5);
      assert.equal(await projection.locator(".castle-arrow").count(), 2);
      assert.deepEqual(await castleTargets(), [base + click]);
      await tapPawnSquare(base + click);
      assert.equal(await projection.locator('[data-square="' + (base + king) + '"]').getAttribute("data-piece"), black ? "k" : "K");
      assert.equal(await projection.locator('[data-square="' + (base + rook) + '"]').getAttribute("data-piece"), black ? "r" : "R");
    }
    await tap("#projection-next");
    const cases = [[2, 3, 7], [2, 3], [7], [], [3, 7], [7], [2, 3], [], [7]];
    for (const [i, files] of cases.entries()) {
      await castleExamples.nth(i).tap();
      await tapPawnSquare(base + 5);
      assert.deepEqual(await castleTargets(), files.map(file => file + base));
      assert.equal(await projection.locator(".castle-attack").count(), i >= 3 && i <= 6 ? 1 : 0);
    }
    await tap("#projection-next");
    await castleExamples.nth(0).tap();
    assert.match(await feedback(), /Knight blocks/);
    await castleExamples.nth(1).tap();
    assert.match(await feedback(), /Rook attacks/);
    await castleExamples.nth(2).tap();
    assert.deepEqual(await castleTargets(), []);
    await tapPawnSquare(base + 5);
    await tapPawnSquare(base + 3);
    assert.match(await feedback(), /Mini Long/);
    await tap("#projection-reset");
    assert.ok(await castleExamples.first().isEnabled());
    await tap("#projection-next");
    if (!black) await tap('[data-topic="castling"]');
  }
  for (const side of ["White", "Black"]) {
    await tap('[data-topic="check"]');
    if (side === "Black") await tap('[data-promoting="Black"]');
    const hit = (white, black) => tap('#projection-board button[data-square="' + (side === "White" ? white : black) + '"]');
    await hit(63, 33);
    assert.equal(await projection.locator(".target").count(), 6);
    assert.equal(await projection.locator(".check-threat").count(), 3);
    await hit(64, 34);
    assert.match(await feedback(), /escaped check/);
    await tap("#projection-reset");
    await hit(87, 17);
    await hit(77, 27);
    await hit(63, 33);
    assert.match(await feedback(), /King captured/);
    await tap("#projection-next");
    await hit(61, 31);
    await hit(43, 53);
    assert.match(await feedback(), /blocked/);
    await tap("#projection-reset");
    await hit(20, 70);
    await hit(23, 73);
    assert.match(await feedback(), /captured the attacker/);
    await tap("#projection-next");
    await hit(65, 35);
    assert.equal(await projection.locator(".check-origin").count(), 1);
    assert.equal(await projection.locator(".target").count(), 3);
    await hit(66, 36);
    assert.match(await feedback(), /escaped check/);
    for (const piece of ["Q", "W"]) {
      await tap("#projection-next");
      await hit(23, 73);
      await hit(12, 82);
      assert.equal(await feedback(), side + " wins · Checkmate");
      assert.equal(await projection.locator('[data-piece="' + piece + '" i]').count(), 1);
    }
    await tap("#projection-next");
    await hit(32, 62);
    await hit(2, 92);
    assert.equal(await feedback(), side + " wins · Checkmate");
    await tap("#projection-next");
  }
  for (const side of ["White", "Black"]) {
    await tap('[data-topic="king-capture"]');
    if (side === "Black") await tap('[data-promoting="Black"]');
    const hit = (white, black) => tap('#projection-board button[data-square="' + (side === "White" ? white : black) + '"]');
    const win = async winner => {
      await tap("#projection-board .capture");
      assert.equal(await feedback(), winner + " wins · King captured");
      assert.equal(await projection.locator('[data-piece="K" i]').count(), 1);
      assert.equal(await projection.locator("button").count(), 0);
    };
    await hit(63, 33);
    await win(side);
    await tap("#projection-next");
    await hit(87, 17);
    await hit(77, 27);
    await win(side === "White" ? "Black" : "White");
    await tap("#projection-next");
    await hit(74, 24);
    assert.equal(await projection.locator(".capture.projected").count(), 1);
    assert.equal(await projection.locator(".check-origin").count(), 1);
    await win(side);
    await tap("#projection-next");
    await hit(53, 43);
    assert.equal(await projection.locator(".route-start").count(), 2);
    await win(side);
    await tap("#projection-next");
    await hit(61, 31);
    await hit(51, 41);
    assert.match(await feedback(), /still on the board/);
    await tap("#projection-reset");
    await hit(54, 44);
    await win(side);
    await tap("#projection-next");
  }
  await tap('[data-topic="draws"]');
  const drawAction = name => page.locator("#draw-actions").getByRole("button", { name, exact: true }).tap();
  assert.match(await page.locator("#mechanic-rule").innerText(), /not been officially verified/);
  await tapPawnSquare(14);
  assert.match(await feedback(), /Stalemate/);
  assert.equal(await projection.locator(".check-threat").count(), 4);
  await tap("#projection-next");
  assert.match(await feedback(), /1 \/ 3/);
  for (let cycle = 0; cycle < 2; cycle++) {
    for (const to of [96, 6, 95, 5]) await tapPawnSquare(to);
    assert.ok((await feedback()).includes((cycle + 2) + " / 3"));
  }
  assert.match(await feedback(), /Threefold repetition/);
  await tap("#projection-next");
  for (const [to, expected] of [[51, /100 \/ 100 .*Fifty moves/], [40, /0 \/ 100 .*Capture/], [77, /0 \/ 100 .*Pawn/]]) {
    await tap("#projection-reset");
    await tapPawnSquare(to);
    assert.match(await feedback(), expected);
  }
  await tap("#projection-next");
  await tapPawnSquare(86);
  assert.match(await feedback(), /Insufficient material/);
  for (const piece of ["Bishop", "Knight"]) {
    await drawAction(piece);
    await tapPawnSquare(84);
    assert.match(await feedback(), /Checkmate/);
  }
  await tap("#projection-next");
  await drawAction("White offers a draw");
  await drawAction("Decline");
  assert.match(await feedback(), /continues/);
  await tap("#projection-reset");
  await drawAction("White offers a draw");
  await drawAction("Accept");
  assert.match(await feedback(), /Draw · Agreement/);
  await tap("#projection-next");
  await drawAction("Checkmate");
  assert.match(await feedback(), /safe on c10/);
  await drawAction("Stalemate");
  await drawAction("Next position");
  await drawAction("Playable");
  await drawAction("Next position");
  await drawAction("Checkmate");
  assert.match(await feedback(), /All three solved/);
  await tap("#projection-next");
  await topics.last().scrollIntoViewIfNeeded();
  await tap("#mechanics .row button");
  assert.equal(await page.locator("#study[open]").count(), 1);
  await tap('[data-open="introduction"]');
  const lesson = page.locator("#introduction[open]");
  assert.equal(await lesson.locator("dt").count(), 4);
  assert.equal(await lesson.locator("[data-square]").count(), 92);
  assert.equal(await lesson.locator(".zone").count(), 8);
  assert.equal(await lesson.locator("[data-piece]").count(), 30);
  assert.deepEqual(await lesson.locator('[data-piece="w" i]').evaluateAll(tiles =>
    tiles.map(tile => [squareName(Number(tile.dataset.square)), tile.dataset.piece])
  ), [["f9", "w"], ["f2", "W"]]);
  await tap("#introduction .row button");
  await page.waitForSelector("#study-board:empty", { state: "attached" });
  await testPieceLessons(page);
  await tap("#study .row button");
  assert.equal(await page.locator("dialog[open]").count(), 0);
  await tap('[data-open="study"]');
  await tap("#interactive-lessons");
  await page.waitForSelector("#preview[open]");
  assert.equal(await page.locator("#study[open]").count(), 0);
  assert.equal(await page.locator("#preview-title").textContent(), "Analysis Board");
  assert.equal(await page.locator("#analysis-engine").isVisible(), true);
  await tap(close);
  assert.equal(await page.locator("dialog[open]").count(), 0);
  await testSettings(page);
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
  assert.equal(await page.locator(".sliding").count(), 0);
  await expectSound("move_self");
  await tap("[data-step=previous]");
  await page.waitForSelector(pawn + '[data-piece="P"]');
  await tap("[data-step=next]");
  await page.waitForSelector(".board-arrows polygon");
  await tap("#engine-toggle");
  await page.waitForSelector(".board-arrows polygon", { state: "detached" });

  // Continue from e5 through Ne8, Ne2, Ng7, O-O, Nf5, Bb4 on the flipped board.
  const square = n => '[data-square="' + n + '"]';
  for (const n of [3,24,96,84,24,36,95,96]) await tap(square(n));
  await tap('#choices button:has-text("Castle")');
  for (const n of [36,55,83,61,55]) await tap(square(n));
  assert.equal(await page.locator(square(76) + ".capture").count(), 1);
  await tap(square(74) + ".target");
  assert.equal(await page.locator("#choice[open]").count(), 0);
  assert.equal(await page.locator(square(74)).getAttribute("data-piece"), "n");
  assert.equal(await page.locator(square(84)).getAttribute("data-piece"), "N");
  assert.equal(await page.locator(square(85)).getAttribute("data-piece"), "W");
  assert.equal(await page.locator("#moves [aria-current]").textContent(), "Ne3");
  await expectSound("move_self");

  await tap(".board-settings summary");
  await tap('[data-formation="analysis"]');
  await page.waitForSelector("#reset-warning");
  await page.selectOption("#first-move", "Black");
  await tap("#include-wizards");
  await tap("#use-formation");
  assert.equal(await page.locator("[data-piece]").count(), 28);
  assert.equal(await page.locator("#moves button").count(), 0);
  for (const n of [23,43,87,77,43,53,82,52]) await tap(square(n));
  assert.equal(await page.locator("#moves .turn-row").first().locator("button").getAttribute("aria-label"), "1. Black d6");
  await tap(square(53));
  await tap(square(62) + ".capture");
  assert.equal(await page.locator(square(52)).getAttribute("data-piece"), null);
  assert.equal(await page.locator(square(62)).getAttribute("data-piece"), "p");
  await expectSound("capture");
  await tap("[data-step=previous]");
  assert.equal(await page.locator(square(52)).getAttribute("data-piece"), "P");

  // Landing on an empty square in the opponent's Magic Square must not capture their piece.
  await page.evaluate(() => {
    const pos = initialPosition({ first: "Black" });
    const cells = pos.cells.replace(/[a-z]/gi, ".").split("");
    Object.assign(cells, { 5:"k", 31:"b", 74:"N", 85:"W", 95:"K" });
    line = new AnalysisLine({ ...pos, cells: cells.join("") });
    renderMoves();
    refreshLine();
  });
  await tap(square(31));
  await tap(square(75) + ".target");
  assert.equal(await page.locator(square(85)).getAttribute("data-piece"), "W");
  assert.equal(await page.locator(square(74)).getAttribute("data-piece"), "N");
  assert.equal(await page.locator(square(75)).getAttribute("data-piece"), "b");
  assert.match(await page.locator("#moves [aria-current]").textContent(), /^Bf3$/);
  // Play real legal moves through the UI, including competing cues.
  for (const [pieces, from, to, option, sound] of [
    [{ e4:"P", f5:"p" }, "e4", "f5", "", "capture"],
    [{ h1:"R", f10:".", c10:"k" }, "f1", "g1", "K2", "castle"],
    [{ h1:"R" }, "f1", "g1", "K2", "check"],
    [{ b8:"P", c9:"r", a9:"q" }, "b8", "a9", "R", "promote"],
    [{ f10:".", c10:"k", d8:"W" }, "d8", "c9", "", "checkmate"],
    [{ f10:".", a9:"k", d8:"Q" }, "d8", "c8", "", "stalemate"],
    [{ g2:"n" }, "f1", "g2", "", "game_end"]
  ]) {
    await page.evaluate(({ pieces, from, to, option }) => {
      const cells = diagram.replace(/[a-z]/gi, ".").split("");
      for (const [square, piece] of Object.entries({ f1:"K", f10:"k", ...pieces })) {
        cells[squareIndex(square)] = piece;
      }
      line = new AnalysisLine({ ...initialPosition(), cells: cells.join("") });
      const move = line.choices(squareIndex(from), squareIndex(to)).find(m => (m.castle || m.promotion || "") === option);
      if (!move) throw new Error("No legal test move " + from + to);
      commit(move, false);
    }, { pieces, from, to, option });
    await expectSound(sound);
  }
  // Clicking the King then the friendly Rook directly executes castling.
  await page.evaluate(() => {
    const cells = diagram.replace(/[a-z]/gi, ".").split("");
    // Keep the Black King off both Rook files so castling does not give check.
    Object.assign(cells, { 3:"k", 92:"R", 95:"K", 97:"R" });
    line = new AnalysisLine({ ...initialPosition(), cells: cells.join("") });
    renderMoves();
    refreshLine();
  });
  await tap(square(95));
  await page.waitForSelector(square(97) + ".target");
  await page.waitForSelector(square(92) + ".target");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForFunction(() => !reducedMotion.matches);
  await tap(square(97));
  assert.equal(await page.locator(square(96)).getAttribute("data-piece"), "K");
  assert.equal(await page.locator(square(95)).getAttribute("data-piece"), "R");
  await expectSound("castle");
  await page.waitForSelector(".sliding", { state: "detached" });
  // Undo and redo a castle on the flipped board. Both pieces travel together.
  for (const step of ["previous", "next"]) {
    const paths = await page.evaluate(step => {
      navigate(step);
      return [...board.querySelectorAll(".sliding")].map(tile => ({
        duration: tile.style.getPropertyValue("--sd"),
        offset: parseFloat(tile.style.getPropertyValue("--sx")),
        animation: getComputedStyle(tile, "::before").animationName
      }));
    }, step);
    assert.equal(paths.length, 2);
    assert.ok(paths.every(p => p.animation === "slide-piece" && p.duration === paths[0].duration));
    assert.ok(paths[0].offset * paths[1].offset < 0);
    await page.waitForSelector(".sliding", { state: "detached" });
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await tap(close);
  await tap("[data-open=setup]");
  await layouts(page, "setup");
  await rotate();
  await tap("#bot-start");
  await expectSound("game_start");
  await layouts(page, "play");
  await rotate();
  await tap(pawn);
  await tap(destination);
  await page.waitForFunction(() => document.querySelectorAll("#moves [data-node]").length === 2);
  await tap("#resign");
  await tap("#keep-playing");
  await tap("#offer-draw");
  await tap("#confirm-action");
  await page.waitForSelector("#game-result[open]");
  await expectSound("game_end");
  assert.equal(await page.locator("#result-title").textContent(), "Draw");
  await tap("#review-game");
  await tap(close);
  await tap("[data-open=setup]");
  await tap('[data-formation="play"]');
  assert.equal(await page.locator("#first-move").inputValue(), "White");
  assert.ok(await page.locator("#include-wizards").isChecked());
  await page.selectOption("#first-move", "Black");
  await tap("#include-wizards");
  await tap("#use-formation");
  // Compact bot play hides notation in portrait. Verify the move on the
  // board first and then read its notation in landscape.
  const waitForBlackMove = async () => {
    await page.waitForSelector('[data-clock="White"].active');
    await page.setViewportSize({ width: 640, height: 360 });
    await page.waitForSelector('#moves button[aria-label^="1. Black"]');
    await rotate();
  };
  await tap("#bot-start");
  await waitForBlackMove();
  assert.equal(await page.locator("[data-piece]").count(), 28);
  await page.waitForSelector('[data-clock="White"].active');

  const resign = async winner => {
    await tap("#resign");
    await tap("#confirm-action");
    await page.waitForSelector("#game-result[open]");
    await expectSound("game_end");
    assert.equal(await page.locator("#result-title").textContent(), winner + " wins");
    assert.equal(await page.locator(".clock.active").count(), 0);
  };
  await expectSound("move_opponent");
  const botSound = await page.evaluate(() => gameAudio.src);
  await resign("Black");
  await layouts(page, "game-result");
  await rotate();
  await tap("#review-game");
  await tap("[data-step=first]");
  await tap("[data-step=last]");
  assert.equal(await page.evaluate(() => gameAudio.src), botSound);
  assert.equal(await page.locator("#turn").textContent(), "Black wins · Resignation");
  assert.equal(await page.locator("#moves [data-node]").count(), 1);
  assert.equal(await page.locator("#game-result[open]").count(), 0);

  // Rematch keeps the original match settings intact.
  await tap("#play-again");
  await tap("#rematch");
  await waitForBlackMove();
  assert.match(await page.locator("#preview-title").textContent(), /Club/);
  assert.equal(await page.locator('[data-clock="White"] .clock-player').textContent(), "You");
  assert.equal(await page.locator("[data-piece]").count(), 28);
  assert.equal(await page.evaluate(() => clockState.inc), 2000);

  // Choosing another bot closes the finished game so closing setup returns to the dashboard.
  await resign("Black");
  await tap("#choose-bot");
  assert.equal(await page.locator("#game-result[open]").count(), 0);
  assert.equal(await page.locator("#preview[open]").count(), 0);
  await tap('label:has(input[value="black"])');
  await tap('label:has(input[name="level"][value="3"])');
  await tap('label:has(input[value="rapid"])');
  await tap('[data-formation="play"]');
  await tap("#include-wizards");
  await tap("#use-formation");
  await tap('#setup button[aria-label="Close"]');
  await page.waitForSelector("[data-open=setup]");
  assert.equal(await page.locator("#game-result[open]").count(), 0);
  assert.equal(await page.locator("#preview[open]").count(), 0);

  await tap("[data-open=setup]");
  await tap("#bot-start");
  assert.match(await page.locator("#preview-title").textContent(), /Focused/);
  assert.equal(await page.locator('[data-clock="Black"] .clock-player').textContent(), "You");
  assert.equal(await page.locator("[data-piece]").count(), 30);
  assert.equal(await page.locator("#moves [data-node]").count(), 0);
  await resign("White");
  await tap("#rematch");
  await expectSound("game_start");
  await page.waitForSelector('[data-clock="Black"].active');
  assert.equal(await page.locator('[data-clock="White"] .clock-time').textContent(), "10:00");
  assert.equal(await page.locator("#play-again").isVisible(), false);
  // Checkmate in Play vs Computer opens the same result dialog.
  await page.evaluate(() => {
    const cells = diagram.replace(/[a-z]/gi, ".").split("");
    for (const [sq, piece] of Object.entries({ f1:"K", c10:"k", d8:"W" })) cells[squareIndex(sq)] = piece;
    line = new AnalysisLine({ ...initialPosition(), cells: cells.join("") });
    clockState.position = line.current;
    const move = line.choices(squareIndex("d8"), squareIndex("c9"))[0];
    commit(move, false);
  });
  await page.waitForSelector("#game-result[open]");
  await expectSound("checkmate");
  assert.equal(await page.locator("#result-title").textContent(), "White wins");
  assert.match(await page.locator("#result-summary").textContent(), /Checkmate · Focused bot/);
  await tap("#review-game");
  assert.equal(await page.locator("#play-again").isVisible(), true);
  await tap("#play-again");
  await tap("#analyze-game");
  await page.waitForSelector("#analysis-engine:not([hidden])");
  assert.equal(await page.locator("#preview-title").textContent(), "Analysis Board");
  await tap(close);
  await page.waitForSelector("[data-open=analysis]");
  assert.deepEqual(errors, []);
}

(async () => {
  for (const engine of [webkit, chromium]) {
    const options = engine === chromium && process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
    const browser = await engine.launch(options);
    try {
      await testDashboard(browser);
      await testHeldPawn(browser);
      await testReviewNavigation(browser);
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
