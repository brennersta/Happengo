/**
 * Phone-width regression for the Discover map and filter sheet.
 * Starts the demo web app, then checks that map pins render and the filter
 * sheet can be tapped. Set SCREENSHOT_DIR to also save 375, 390, 1024, and 1440 shots.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, webkit } from "playwright";

import { serveE2eExport } from "./serve-e2e-export.mjs";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.E2E_PORT ?? 8095);
const base = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${port}`;
const screenshotDir = process.env.SCREENSHOT_DIR;
const liveEventPath = "/events/00000000-0000-4000-8000-000000000001";
const unlistedToken = "fixture-share-token";
const incidentPath = "/incidents/00000000-0000-4000-8000-000000000202";

const cspErrors = new Set();
const appOrigins = new Set([new URL(base).origin]);

async function launchBrowser() {
  const shared = { args: ["--no-sandbox", "--disable-dev-shm-usage"] };
  try {
    return await chromium.launch({ ...shared, channel: "chrome" });
  } catch {
    try {
      return await chromium.launch(shared);
    } catch {
      const { execFileSync } = await import("node:child_process");
      execFileSync("pnpm", ["exec", "playwright", "install", "chromium"], { cwd: appRoot, stdio: "inherit" });
      return chromium.launch(shared);
    }
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function prepare(page) {
  page.on("console", (message) => {
    if (/content security policy/i.test(message.text())) cspErrors.add(message.text());
  });
  page.on("response", (response) => {
    if (!response.request().isNavigationRequest() || !appOrigins.has(new URL(response.url()).origin)
      || response.status() >= 300) return;
    const headers = response.headers();
    if (!headers["content-security-policy"] || headers["content-security-policy-report-only"]) {
      cspErrors.add(`Expected an enforcing-only Content Security Policy on ${new URL(response.url()).pathname}`);
    }
  });
}

async function openDiscover(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.goto(base, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.waitForSelector("canvas.maplibregl-canvas", { timeout: 45_000 });
  await page.waitForSelector(".maplibregl-marker", { timeout: 45_000 });
  const covered = await page.evaluate(({ width, height }) => [...document.querySelectorAll("div")].some((el) => {
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.backgroundColor === "rgb(242, 242, 242)" && rect.width > width * 0.8 && rect.height > height * 0.6;
  }), { width, height });
  assert(!covered, `The navigation background still covers the map at ${width}x${height}.`);
  const markers = await page.locator(".maplibregl-marker").count();
  assert(markers > 0, "Expected Discover map pins.");
}

async function openFilters(page) {
  await page.getByRole("button", { name: /^Filters/ }).click();
  const today = page.getByRole("checkbox", { name: /^Today/ });
  const colorOf = () => page.evaluate(() => {
    const chip = [...document.querySelectorAll("[role='checkbox']")].find((el) => (el.getAttribute("aria-label") || "").startsWith("Today"));
    return chip ? getComputedStyle(chip).backgroundColor : "";
  });
  const before = await colorOf();
  await today.click({ timeout: 10_000 });
  const after = await colorOf();
  assert(before !== "" && before !== after, `The Today filter did not toggle (${before} -> ${after}).`);
  const apply = page.getByRole("button", { name: "Apply Filters" });
  await apply.waitFor({ state: "visible" });
  const box = await apply.boundingBox();
  assert(box, "Apply Filters has no box.");
  const viewport = page.viewportSize();
  assert(box.y >= 0 && box.y + box.height <= viewport.height + 1, `Apply Filters is outside the viewport (${box.y}, ${box.height}, viewport ${viewport.height}).`);
  const hit = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    const control = el?.closest?.("[role='button']");
    return control?.textContent ?? "";
  }, { x: box.x + box.width / 2, y: box.y + Math.min(box.height / 2, 12) });
  assert(hit.includes("Apply Filters"), `Apply Filters is covered. Hit "${hit}".`);
  return apply;
}

async function assertEstonianFilters(browser) {
  const page = await browser.newPage({ viewport: { width: 320, height: 740 }, locale: "en" });
  try {
    await page.addInitScript(() => localStorage.setItem("happengo.discover-tour", "seen"));
    prepare(page);
    await page.goto(`${base}/profile`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: /^Language:/ }).click();
    await page.getByRole("radio", { name: "Eesti" }).click();
    await page.getByRole("tab", { name: "Avasta", exact: true }).click();
    assert(await page.locator("html").getAttribute("lang") === "et", "The Estonian language was not applied to the page.");
    await page.getByRole("button", { name: /^Filtrid/ }).click();
    const chip = page.getByRole("checkbox", { name: /^Sport, [0-9]+$/ });
    await chip.click();
    assert(await chip.getAttribute("aria-checked") === "true", "The sports filter is not checked.");
    assert(await chip.getByText("Sport", { exact: true }).isVisible(), "The selected sports label is missing.");
    assert(await chip.getByText(/^\d+$/).isVisible(), "The sports count badge is missing.");
  } finally {
    await page.close();
  }
}

async function assertCompactWelcome(browser) {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 }, locale: "pt-BR", isMobile: true });
  try {
    await context.addInitScript(() => localStorage.setItem("happengo.locale", "pt-BR"));
    const page = await context.newPage();
    prepare(page);
    await page.goto(base, { waitUntil: "domcontentloaded" });
    const card = page.getByTestId("welcome-card");
    await card.getByRole("heading", { name: "Sempre tem algo acontecendo!" }).waitFor();
    assert(await page.locator("html").getAttribute("translate") === "no", "Browser translation can rewrite localized welcome copy.");
    await card.getByText("happengo", { exact: true }).waitFor();
    const skip = card.getByRole("button", { name: "Pular", exact: true });
    for (const node of [card, card.getByRole("button", { name: "Vamos descobrir" }), card.getByTestId("welcome-hint"), skip]) {
      const box = await node.boundingBox();
      assert(box && box.y >= 0 && box.y + box.height <= 640, "Welcome content overflows the 360×640 viewport.");
    }
    await page.setViewportSize({ width: 320, height: 340 });
    await skip.scrollIntoViewIfNeeded();
    const shortBox = await skip.boundingBox();
    assert(shortBox && shortBox.y >= 0 && shortBox.y + shortBox.height <= 340, "Skip is clipped on a short viewport.");
    await skip.click();
    assert(await page.evaluate(() => localStorage.getItem("happengo.discover-tour")) === "seen", "Welcome skip did not persist.");
  } finally { await context.close(); }
}

async function assertLocateFeedback(browser) {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, locale: "pt-BR" });
    try {
      await page.addInitScript(() => {
        localStorage.setItem("happengo.locale", "pt-BR");
        localStorage.setItem("happengo.discover-tour", "seen");
        Object.defineProperty(navigator, "permissions", {
          value: { query: async () => ({ state: "prompt" }) },
        });
        Object.defineProperty(navigator.geolocation, "getCurrentPosition", {
          value: (success, failure) => {
            window.completeLocate = (granted) => {
              if (granted) success({ coords: { latitude: 58.378, longitude: 26.729 } });
              else failure({ code: 1 });
            };
          },
        });
      });
      prepare(page);
      await page.goto(base, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("canvas.maplibregl-canvas");
      const locate = page.getByRole("button", { name: "Usar minha localização" });
      await locate.click();
      await page.getByText("Buscando sua localização…").waitFor();
      assert(await locate.isDisabled(), "Locate should wait for the pending request.");
      await page.evaluate(() => window.completeLocate(false));
      const failure = page.getByText("Não foi possível encontrar sua localização.", { exact: false });
      await failure.waitFor();
      await locate.click();
      await page.getByText("Buscando sua localização…").waitFor();
      await page.evaluate(() => window.completeLocate(true));
      await failure.waitFor({ state: "hidden" });
      await page.waitForFunction(() => {
        const view = JSON.parse(localStorage.getItem("happengo.last-map-view") ?? "null");
        return view && Math.abs(view.center.latitude - 58.378) < 0.001 &&
          Math.abs(view.center.longitude - 26.729) < 0.001;
      });
    } finally {
      await page.close();
    }
  }
}

async function assertDismissibleMapHint(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 670 }, colorScheme: "dark" });
  try {
    prepare(page);
    await page.addInitScript(() => {
      localStorage.setItem("happengo.locale", "en");
      localStorage.setItem("happengo.discover-tour", "seen");
      localStorage.setItem("happengo.last-map-view", JSON.stringify({
        center: { latitude: 38.7223, longitude: -9.1393 }, zoom: 12,
      }));
    });
    await page.goto(base, { waitUntil: "domcontentloaded" });
    const invite = page.getByTestId("map-empty-hint");
    const list = page.getByRole("button", { name: "List", exact: true });
    await invite.getByText("No events nearby.", { exact: true }).waitFor();
    await list.waitFor();
    const cardBox = await invite.boundingBox();
    const listBox = await list.boundingBox();
    assert(cardBox && listBox && !intersects(cardBox, listBox) && cardBox.height <= 68,
      "The empty map hint is too large or overlaps the list button.");
    await page.waitForFunction(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)
      ?.matches("canvas.maplibregl-canvas"));
    await invite.getByRole("link", { name: "Create one?" }).waitFor();
    assert(await invite.getByRole("button").count() === 1, "The hint should only contain a dismiss button.");
    await shot(page, "discover-empty-map-hint-390.png");
    await invite.getByRole("button", { name: "Dismiss event suggestion" }).click();
    await invite.waitFor({ state: "hidden" });
    await list.click();
    await page.getByTestId("tour-list-panel").getByRole("heading", { name: "No events here yet" }).waitFor();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await list.waitFor();
    assert(!(await invite.isVisible()), "The dismissed map invitation reappeared after switching views.");
  } finally { await page.close(); }
}

async function assertSimpleIncidentCreate(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 670 } });
  try {
    prepare(page);
    await page.addInitScript(() => {
      localStorage.setItem("happengo.locale", "en");
      localStorage.setItem("happengo.discover-tour", "seen");
    });
    await page.goto(`${base}/incidents/create`, { waitUntil: "domcontentloaded" });
    const picker = page.getByRole("button", { name: "Choose a point on the map" });
    await picker.waitFor();
    await page.getByRole("textbox", { name: "What can people nearby see?" }).fill("Tree blocking the street");
    await page.getByRole("combobox").waitFor();
    const map = page.getByTestId("incident-create-map");
    assert(!(await map.isVisible()), "The incident map picker opened by default.");
    await picker.click();
    await map.waitFor();
    await picker.click();
    await map.waitFor({ state: "hidden" });
    assert(await page.getByRole("textbox", { name: "What can people nearby see?" }).inputValue() === "Tree blocking the street",
      "Collapsing the map changed the report description.");
  } finally { await page.close(); }
}

async function assertEscapeSkips(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(() => {
    localStorage.setItem("happengo.locale", "en");
  });
  const page = await context.newPage();
  prepare(page);
  try {
    await page.goto(base, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.getByRole("button", { name: "Let’s discover" }).click();
    await page.locator(`[data-testid="tour-progress-track"][aria-valuetext=${JSON.stringify("Step 1 of 9")}]`).waitFor({ timeout: 20_000 });
    await page.keyboard.press("Escape");
    await page.getByTestId("discover-tour").waitFor({ state: "hidden" });
    await page.reload({ waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.waitForSelector("canvas.maplibregl-canvas", { timeout: 45_000 });
    await delay(600);
    assert(await page.getByTestId("discover-tour").count() === 0, "Escape did not keep the tour skipped.");
    await page.evaluate(() => localStorage.removeItem("happengo.discover-tour"));
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    assert(await page.evaluate(() => localStorage.getItem("happengo.discover-tour")) === "seen", "Skipping the welcome did not persist.");
    assert(!(await page.getByTestId("discover-tour").isVisible()), "Skipping the welcome started the tour.");
  } finally {
    await context.close();
  }
}

async function assertTextFits(label, container = label) {
  await label.waitFor();
  const bounds = await container.boundingBox();
  assert(bounds, "Missing text container bounds.");
  assert(await label.evaluate((node, box) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()];
    return rects.length > 0 && rects.every((rect) =>
      rect.left >= box.x - 1 && rect.right <= box.x + box.width + 1 &&
      rect.top >= box.y - 1 && rect.bottom <= box.y + box.height + 1 &&
      rect.left >= -1 && rect.right <= window.innerWidth + 1);
  }, bounds), `Text is clipped: ${await label.textContent()}`);
}

async function assertDurationGrid(page, width, pt) {
  const advanced = page.getByTestId("event-create-advanced");
  await advanced.waitFor();
  assert(await advanced.getAttribute("aria-expanded") === "false", "Advanced event settings opened by default.");
  assert(await page.getByTestId("create-when").isVisible(), "Timing controls should be visible on the basic form.");
  assert(!(await page.getByTestId("event-photo-grid").isVisible()), "The photo picker is visible on the basic form.");
  assert(await page.getByTestId("event-create-map").isVisible(), "The map picker should be visible on the basic form.");
  if (width >= 1024) {
    assert(await page.getByTestId("event-create-tags").count() === 0, "Desktop tags have a disclosure button.");
    assert(await page.getByTestId("event-create-tag-options").getByRole("checkbox").count() === 10, "Desktop should show all ten tags.");
  }
  const mode = page.getByTestId("create-when");
  const now = mode.getByRole("radio", { name: pt ? "Começar agora" : "Start now", exact: true });
  await now.waitFor();
  assert(await now.getAttribute("aria-checked") === "true", "The create form did not default to Start now.");
  const grid = page.getByTestId("create-durations");
  const chips = ["15m", "30m", "1h", "2h", "4h", "6h"].map((name) =>
    grid.getByRole("checkbox", { name, exact: true }));
  await chips[0].scrollIntoViewIfNeeded();
  const bounds = await grid.boundingBox();
  const boxes = await Promise.all(chips.map((chip) => chip.boundingBox()));
  assert(bounds && boxes.every((box) => box && box.x >= bounds.x - 1 && box.x + box.width <= bounds.x + bounds.width + 1),
    "A duration chip overflowed its grid.");
  for (const row of [boxes.slice(0, 3), boxes.slice(3)]) {
    assert(row.every((box) => Math.abs(box.y - row[0].y) <= 1) &&
      row.every((box, index) => !index || box.x >= row[index - 1].x + row[index - 1].width - 1), "Expected three chips in each duration row.");
  }
  assert(boxes[3].y >= boxes[0].y + boxes[0].height - 1, "The duration chips did not form two rows.");
  assert(await chips[3].getAttribute("aria-checked") === "true", "Expected 2h to be selected by default.");
  assert(await page.locator("[data-tab-bar]").count() === 0, "The tab bar is visible on Create.");
  await shot(page, `create-default-${width}-${pt ? "pt-BR" : "en"}-${await page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")}.png`);
  await mode.getByRole("radio", { name: pt ? "Agendar para depois" : "Schedule for later" }).click();
  await page.locator('input[type="date"]').first().waitFor();
}

async function assertFilterSheet(page, pt, prefix) {
  const panel = page.getByTestId("filters-panel");
  await panel.waitFor();
  const box = await panel.boundingBox();
  assert(box && box.height >= page.viewportSize().height * 0.9, "The phone filter sheet does not use the available height.");
  assert(await panel.getByRole("radiogroup", { name: pt ? "Idioma" : "Language" }).count() === 0, "Filters contain an app language picker.");
  assert(await page.locator("[data-tab-bar]").count() === 0, "The tab bar overlays the filter sheet.");
  const apply = panel.getByRole("button", { name: pt ? "Aplicar filtros" : "Apply Filters" });
  const clear = panel.getByRole("button", { name: pt ? "Limpar tudo" : "Clear all" });
  const applyBox = await apply.boundingBox();
  const clearBox = await clear.boundingBox();
  assert(applyBox && clearBox && clearBox.y + clearBox.height <= box.y + box.height + 1, "The filter footer is clipped.");
  await panel.getByRole("checkbox", { name: pt ? /^Música/ : /^Music/ }).scrollIntoViewIfNeeded();
  await panel.getByRole("switch", { name: pt ? "Acontecendo agora" : "Happening now" }).scrollIntoViewIfNeeded();
  const after = await apply.boundingBox();
  assert(after && Math.abs(after.y - applyBox.y) <= 1, "The filter footer moved when tags were scrolled.");
  await shot(page, `filters-expanded-${prefix}.png`);
}

async function assertSamePlaceEvents(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  try {
    prepare(page);
    await page.addInitScript(() => {
      localStorage.setItem("happengo.locale", "en");
      localStorage.setItem("happengo.discover-tour", "seen");
      localStorage.setItem("happengo.last-map-view", JSON.stringify({
        center: { longitude: 24.7536, latitude: 59.437 }, zoom: 12,
      }));
    });
    await openDiscover(page, 390, 844);
    await page.evaluate(async () => {
      const now = Date.now();
      for (const [title, latitude, minutes, tag, language] of [
        ["Same place early", 59.427, 2, "Music", "ru"],
        ["Same place later", 59.427, 20, "Family", "et"],
        ["Elsewhere event", 59.459, 10, "Tech", "en"],
      ]) {
        const response = await fetch("http://localhost:5080/v1/events", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            title, description: language === "et" ? "Short description." : "An event preview with a description that wraps to two lines on the phone.", latitude, longitude: 24.7536, tags: [tag], languages: [language], timeZoneId: "Europe/Tallinn", address: title,
            startAt: new Date(now + minutes * 60_000).toISOString(), endAt: new Date(now + 7_200_000).toISOString(),
            visibility: "public", approvalMode: "open",
          }),
        });
        if (!response.ok) throw new Error(`Fixture create failed: ${response.status}`);
      }
    });
    await page.getByTestId("tour-filters").click();
    const filters = page.getByTestId("filters-panel");
    await filters.getByRole("switch", { name: /^Happening now, \d+$/ }).waitFor();
    for (const name of [/^Anytime, \d+$/, /^Today, \d+$/, /^This weekend, \d+$/, /^Next 7 days, \d+$/]) {
      await filters.getByRole("checkbox", { name }).waitFor();
    }
    for (const tag of [/^Music/, /^Family/, /^Tech/]) await page.getByRole("checkbox", { name: tag }).click();
    await page.getByRole("button", { name: "Apply Filters" }).click();
    const pin = page.getByRole("button", { name: "Same place early, 2 events at this place", exact: true });
    await pin.locator('[data-place-count="2"]').waitFor().catch(async (error) => {
      const labels = await page.locator(".maplibregl-marker").evaluateAll((pins) =>
        pins.map((pin) => pin.getAttribute("aria-label")));
      throw new Error(`The same-place pin did not appear. Rendered pins: ${JSON.stringify(labels)}`, { cause: error });
    });
    assert(await pin.count() === 1, "The same-place events did not share one pin.");
    await page.locator('.maplibregl-marker[aria-label^="Elsewhere event"]').waitFor();
    const stayedTappable = await pin.evaluate(async (marker) => {
      const centerX = Math.round(innerWidth / 2);
      const centerY = Math.round(innerHeight / 2);
      const box = marker.getBoundingClientRect();
      const originalTranslate = marker.style.translate;
      marker.style.translate = `${centerX - box.x - box.width / 2}px ${centerY - box.y - box.height / 2}px`;
      try {
        await new Promise((resolve) => setTimeout(resolve, 850));
        return marker.contains(document.elementFromPoint(centerX, centerY));
      } finally {
        marker.style.translate = originalTranslate;
      }
    });
    assert(stayedTappable, "A marker at the center became untappable after the map overlay check.");
    const originalPin = await pin.elementHandle();
    await pin.click();
    const card = page.getByTestId("tour-preview");
    const previewTitle = card.getByTestId("map-preview-title");
    const previewTag = card.getByTestId("event-preview-tags").getByText("Music", { exact: true });
    assert(await previewTag.evaluate((text) => getComputedStyle(text.parentElement).backgroundColor !== "rgba(0, 0, 0, 0)"),
      "The event preview tag lacks a pill background.");
    const viewEvent = card.getByRole("button", { name: "View Event", exact: true });
    assert(await card.getByText("More at this place", { exact: true }).count() === 0, "The preview still shows the redundant place section.");
    const dots = card.getByTestId("same-place-dots");
    await dots.getByRole("button", { name: "Same place early, 1 of 2" }).waitFor();
    const pointer = page.getByTestId("map-preview-pointer");
    await pointer.waitFor();
    const before = await pin.boundingBox();
    assert(await pin.evaluate((node, original) => node === original, originalPin), "Moving the map replaced a visible pin.");
    const arrow = await pointer.boundingBox();
    const cardBox = await card.boundingBox();
    const cover = await card.getByTestId("event-preview-cover").boundingBox();
    assert(cover && Math.abs(cover.height - 64) < 1, "The preview cover should use half its previous height.");
    assert(before && cardBox, "The preview and pin should both be visible.");
    const markerShape = await pin.locator("[data-marker-pin]").boundingBox();
    const abovePin = markerShape && cardBox.y + cardBox.height < markerShape.y;
    assert(markerShape && (abovePin || cardBox.y > markerShape.y + markerShape.height), "The preview should leave the entire pin visible.");
    const arrowGap = arrow && (abovePin ? arrow.y + arrow.height - markerShape.y : arrow.y - markerShape.y - markerShape.height);
    assert(arrow && Math.abs(arrowGap) < 4 &&
      Math.abs(arrow.x + arrow.width / 2 - before.x - before.width / 2) < 4, "The pointer should touch the visible pin.");

    await page.emulateMedia({ reducedMotion: "no-preference" });
    const slidingContent = card.locator('[data-preview-swipe="true"]').first();
    const touch = await page.context().newCDPSession(page);
    const x = cardBox.x + cardBox.width / 2;
    const startY = cardBox.y + cardBox.height / 2;
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: startY }] });
    for (const distance of [16, 40, 75]) {
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - distance, y: startY }] });
    }
    assert(Number(await slidingContent.evaluate((node) => getComputedStyle(node).opacity)) < 1,
      "The preview did not visibly follow the swipe.");
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await touch.detach();
    await previewTitle.getByText("Same place later", { exact: true }).waitFor();
    await page.waitForFunction(() => {
      const content = document.querySelector('[data-preview-swipe="true"]');
      return content && getComputedStyle(content).opacity === "1";
    });
    await page.waitForFunction((initialHeight) => {
      const currentHeight = document.querySelector('[data-testid="tour-preview"]')?.getBoundingClientRect().height;
      return currentHeight != null && currentHeight < initialHeight - 8;
    }, cardBox.height);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await dots.getByRole("button", { name: "Same place early, 1 of 2" }).tap();
    await previewTitle.getByText("Same place early", { exact: true }).waitFor();
    assert(JSON.stringify(await pin.boundingBox()) === JSON.stringify(before), "Paging between events moved the map.");
    await page.waitForFunction((initialHeight) => {
      const currentHeight = document.querySelector('[data-testid="tour-preview"]')?.getBoundingClientRect().height;
      return currentHeight != null && Math.abs(currentHeight - initialHeight) < 2;
    }, cardBox.height);
    await page.mouse.move(cardBox.x + 100, cardBox.y + cardBox.height / 2);
    await page.mouse.wheel(100, 0);
    await previewTitle.getByText("Same place later", { exact: true }).waitFor();
    await page.mouse.wheel(-100, 0);
    await previewTitle.getByText("Same place early", { exact: true }).waitFor();
    await card.focus();
    await page.keyboard.press("ArrowRight");
    await previewTitle.getByText("Same place later", { exact: true }).waitFor();
    await page.keyboard.press("ArrowLeft");
    await previewTitle.getByText("Same place early", { exact: true }).waitFor();
    const action = await viewEvent.boundingBox();
    assert(action && action.y + action.height <= cardBox.y + cardBox.height - 12,
      "The View Event button is clipped or missing its bottom inset.");
    await viewEvent.click();
    const detailTitle = page.getByTestId("event-detail-title");
    await detailTitle.getByText("Same place early", { exact: true }).waitFor();
    await page.getByTestId("event-detail-facts").getByText("Русский", { exact: true }).waitFor();
    assert(await page.getByTestId("event-detail-tag").first().evaluate((tag) =>
      getComputedStyle(tag).backgroundColor !== "rgba(0, 0, 0, 0)"), "The event detail tag lacks a pill background.");
    const actions = page.getByRole("button", { name: "More event actions" });
    const share = page.getByRole("button", { name: "Share", exact: true });
    await share.waitFor({ state: "hidden" });
    const detailFacts = page.getByTestId("event-detail-facts");
    const factsTop = (await detailFacts.boundingBox())?.y;
    await actions.click();
    await share.waitFor();
    assert((await detailFacts.boundingBox())?.y === factsTop, "Opening event actions shifted the details.");
    await page.getByRole("button", { name: "Edit event", exact: true }).waitFor();
    await actions.click();
    await share.waitFor({ state: "hidden" });
    const navigation = page.getByTestId("event-detail-place-navigation");
    const detailBox = await page.getByTestId("event-detail-card").boundingBox();
    assert(detailBox, "The event details are missing.");
    await page.mouse.move(detailBox.x + 50, detailBox.y + 50);
    await page.mouse.wheel(100, 0);
    await detailTitle.getByText("Same place later", { exact: true }).waitFor();
    await navigation.getByRole("button", { name: "Previous event", exact: true }).click();
    await detailTitle.getByText("Same place early", { exact: true }).waitFor();
    await page.locator("[data-popup-placement]").getByRole("button", { name: "Close", exact: true }).click();
    await detailTitle.waitFor({ state: "hidden" });
    await page.getByTestId("tour-filters").click();
    await page.getByRole("button", { name: /Filter by event language/ }).click();
    await page.getByRole("checkbox", { name: /^Русский, \d+$/ }).click();
    await page.getByRole("button", { name: "Apply Filters" }).click();
    const single = page.locator('.maplibregl-marker[aria-label^="Same place early"]');
    await pin.waitFor({ state: "hidden" });
    await single.waitFor();
    await page.locator('.maplibregl-marker[aria-label^="Elsewhere event"]').waitFor({ state: "hidden" });
    assert(await single.locator("[data-place-count]").count() === 0, "A single filtered event kept its place badge.");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const titleSearch = page.getByRole("combobox", { name: "Search places or events" });
    await titleSearch.fill("SAME PLACE");
    await page.getByRole("button", { name: /^Same place early, Event$/ }).waitFor();
    assert(await page.getByRole("button", { name: /^Same place later, Event$/ }).count() === 0,
      "Title search included an event excluded by the language filter.");
    await page.getByRole("button", { name: /^Same place early, Event$/ }).click();
    await previewTitle.getByText("Same place early", { exact: true }).waitFor();
    const searchZoom = await page.evaluate(() => JSON.parse(localStorage.getItem("happengo.last-map-view") ?? "{}").zoom);
    assert(searchZoom >= 17.99, "Opening the search result preview interrupted the map zoom.");
    assert(await dots.count() === 0, "A single filtered event kept its page dots.");
  } finally {
    await page.close();
  }
}

async function assertPhonePreview(page, pt, prefix) {
  const marker = (title) => page.locator(`.maplibregl-marker[aria-label^="${title}"]`);
  const markers = ["Preview north", "Preview south"];
  await page.evaluate(async (titles) => {
    const now = Date.now();
    for (const [index, title] of titles.entries()) {
      const response = await fetch("http://localhost:5080/v1/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title, startAt: new Date(now + 60_000).toISOString(), endAt: new Date(now + 7_200_000).toISOString(),
          timeZoneId: "Europe/Tallinn", address: "Tallinn", longitude: 24.7536,
          latitude: index ? 59.383 : 59.476, tags: index ? ["Outdoor", "Music"] : ["Music"], visibility: "public", approvalMode: "open",
        }),
      });
      if (!response.ok) throw new Error(`Fixture create failed: ${response.status}`);
      if (index === 0) {
        const { id } = await response.json();
        const image = await fetch("/icon-512.png").then((response) => response.blob());
        for (let photo = 0; photo < 10; photo += 1) {
          const form = new FormData();
          form.append("file", image, `preview-${photo}.png`);
          const upload = await fetch(`http://localhost:5080/v1/events/${id}/photos`, { method: "POST", body: form });
          if (!upload.ok) throw new Error(`Preview photo fixture failed: ${upload.status}`);
        }
      }
    }
  }, markers);
  const trackViews = prefix === "390-en-light";
  if (trackViews) {
    await page.evaluate(() => {
      sessionStorage.setItem("demoRole", "stranger");
      window.eventViewReceipts = [];
      const original = window.fetch;
      window.fetch = async (input, init) => {
        const request = new Request(input instanceof Request ? input.clone() : input, init);
        const path = new URL(request.url).pathname;
        const body = request.method === "POST" && path.endsWith("/views") ? await request.clone().json() : null;
        const response = await original(input, init);
        if (body && response.status === 204) window.eventViewReceipts.push({ path, kind: body.kind });
        return response;
      };
    });
  }
  await page.getByTestId("tour-filters").click();
  await page.getByRole("checkbox", { name: pt ? /^Música/ : /^Music/ }).click();
  await page.getByRole("button", { name: pt ? "Aplicar filtros" : "Apply Filters" }).click();
  await marker(markers[0]).click();
  const preview = page.getByTestId("tour-preview");
  await preview.getByText(markers[0], { exact: true }).waitFor();
  await preview.getByText("+9", { exact: true }).waitFor();
  assert(await preview.getByTestId("event-preview-cover").locator("img").count() === 1, "The preview exposed more than its cover.");
  const view = preview.getByRole("button", { name: pt ? "Ver evento" : "View Event", exact: true });
  await view.click({ trial: true });
  const tabBar = page.locator("[data-tab-bar]");
  await tabBar.waitFor({ state: "hidden" });
  for (const control of [page.getByTestId("tour-create"), page.getByTestId("tour-list"),
    page.getByRole("button", { name: pt ? "Usar minha localização" : "Locate me", exact: true }),
    page.locator(".maplibregl-ctrl-zoom-in")]) await control.waitFor({ state: "hidden" });
  const mapBox = await page.getByTestId("tour-map").boundingBox();
  const header = await page.getByTestId("discover-phone-header").boundingBox();
  const card = await preview.boundingBox();
  assert(mapBox && header && card && card.y > header.y + header.height &&
    card.y + card.height <= mapBox.y + mapBox.height, "Preview overlaps the search header or map bottom.");
  await shot(page, `preview-${prefix}.png`);
  await marker(markers[1]).click();
  await preview.getByText(markers[1], { exact: true }).waitFor();
  assert(await preview.getByText("+9", { exact: true }).count() === 0, "A marker without a gallery showed another event's count.");
  await preview.getByTestId("event-preview-waves").waitFor();
  await preview.getByTestId("event-preview-tags").getByText(pt ? "Ao ar livre" : "Outdoor", { exact: true }).waitFor();
  assert(await preview.getByTestId("event-preview-cover").locator("img").count() === 0, "The photo-free preview should use the wave artwork.");
  const background = await page.locator("canvas.maplibregl-canvas").evaluate((canvas) => {
    const box = canvas.getBoundingClientRect();
    for (let y = box.top + 75; y < box.bottom - 15; y += 20) {
      for (let x = box.left + 15; x < box.right - 15; x += 20) {
        if (document.elementFromPoint(x, y) === canvas) return { x, y };
      }
    }
    return null;
  });
  assert(background, "Could not find a map background tap target.");
  await page.mouse.click(background.x, background.y);
  await preview.waitFor({ state: "hidden" });
  await tabBar.waitFor();
  await marker(markers[0]).click();
  await view.click();
  await page.waitForURL(/\/events\//);
  await tabBar.waitFor({ state: "hidden" });
  if (trackViews) {
    const eventId = new URL(page.url()).pathname.split("/").at(-1);
    await page.waitForFunction((id) => ["preview", "page"].every((kind) =>
      window.eventViewReceipts.some((receipt) => receipt.path === `/v1/events/${id}/views` && receipt.kind === kind)), eventId);
    await page.evaluate(() => sessionStorage.setItem("demoRole", "host"));
    await page.goBack();
    if (!(await view.isVisible())) await marker(markers[0]).click();
    await view.click();
    await page.getByText("Preview opens: 1", { exact: true }).waitFor();
    await page.getByText("Page views: 1", { exact: true }).waitFor();
    await page.evaluate(() => sessionStorage.removeItem("demoRole"));
  }

  await page.goBack();
  await page.getByTestId("tour-filters").waitFor();
  await tabBar.waitFor();
}

async function captureCompactDiscover(browser) {
  for (const [width, locale, labels, colorScheme = "light"] of [
    [320, "pt-BR", ["Descobrir", "Meus Eventos", "Amigos", "Perfil"]],
    [360, "pt-BR", ["Descobrir", "Meus Eventos", "Amigos", "Perfil"]],
    [320, "en", ["Discover", "My Events", "Friends", "Profile"]],
    [360, "en", ["Discover", "My Events", "Friends", "Profile"]],
    [390, "pt-BR", ["Descobrir", "Meus Eventos", "Amigos", "Perfil"], "dark"],
    [390, "pt-BR", ["Descobrir", "Meus Eventos", "Amigos", "Perfil"]],
    [390, "en", ["Discover", "My Events", "Friends", "Profile"]],
  ]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, colorScheme });
    try {
      await context.addInitScript((language) => {
        if (!localStorage.getItem("happengo.locale")) localStorage.setItem("happengo.locale", language);
      }, locale);
      const page = await context.newPage();
      prepare(page);
      await page.goto(base, { waitUntil: "domcontentloaded", timeout: 120_000 });
      const pt = locale === "pt-BR";
      const next = page.getByRole("button", { name: pt ? "Próximo" : "Next", exact: true });
      const tour = page.getByTestId("discover-tour");
      await page.getByRole("button", { name: pt ? "Vamos descobrir" : "Let’s discover", exact: true }).click();
      await tour.waitFor({ timeout: 45_000 });
      await next.click();
      await next.click();
      await page.locator(".maplibregl-marker[data-tour-highlight]").waitFor();
      assert(await page.getByTestId("tour-example-label").count() === 0, "Sample labels should not cover the pins.");
      await shot(page, `tour-pins-${width}-${locale}.png`);
      await page.keyboard.press("Escape");
      await tour.waitFor({ state: "hidden" });
      for (const name of labels) {
        const tab = page.getByRole("tab", { name, exact: true });
        const text = tab.getByText(name, { exact: true });
        await assertTextFits(text, tab);
        assert(await text.evaluate((node) => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return range.getClientRects().length === 1 && node.scrollWidth <= node.clientWidth;
        }), `Tab ${name} wraps or truncates.`);
      }
      const prefix = `${width}-${locale}-${colorScheme}`;
      const locate = page.getByRole("button", { name: pt ? "Usar minha localização" : "Locate me", exact: true });
      const locateBox = await locate.boundingBox();
      const pill = await page.getByTestId("tour-tabs").boundingBox();
      assert(locateBox && pill && pill.y - (locateBox.y + locateBox.height) >= 15.9, "Locate is too close to the tab bar.");
      const zoom = await page.locator(".maplibregl-ctrl-zoom-out").boundingBox();
      const create = await page.getByTestId("tour-create").boundingBox();
      const list = await page.getByTestId("tour-list").boundingBox();
      assert(zoom && create && list && list.y + list.height < create.y &&
        [locateBox, create, list].every((control) => !intersects(zoom, control)), "Phone map controls overlap.");
      // MapLibre starts in the top-left fallback if it initializes before the mobile inset.
      const zoomOnRightRail = zoom.x < locateBox.x + locateBox.width && locateBox.x < zoom.x + zoom.width;
      if (zoomOnRightRail) {
        assert(create.y + create.height < zoom.y && zoom.y + zoom.height < locateBox.y,
          "The map zoom is out of order on the phone control rail.");
      }
      await shot(page, `discover-locate-${prefix}.png`);
      const filters = page.getByTestId("tour-filters");
      await filters.click();
      await assertFilterSheet(page, pt, prefix);
      await page.getByRole("checkbox", { name: pt ? /^Hoje/ : /^Today/ }).click();
      await page.getByRole("button", { name: pt ? "Aplicar filtros" : "Apply Filters" }).click();
      const badge = filters.getByText("1", { exact: true });
      await assertTextFits(badge, badge.locator(".."));
      await shot(page, `discover-tabs-and-badge-${width}-${locale}.png`);
      await filters.click();
      await page.getByRole("button", { name: pt ? "Limpar tudo" : "Clear all" }).click();
      await assertPhonePreview(page, pt, prefix);
      for (const name of [labels[1], labels[2], labels[3]]) {
        await page.getByRole("tab", { name, exact: true }).click();
        await page.getByTestId("tour-tabs").waitFor();
      }
      const language = page.getByRole("radiogroup", { name: pt ? "Idioma" : "Language" });
      const languageButton = page.getByRole("button", { name: pt ? /^Idioma:/ : /^Language:/ });
      await languageButton.waitFor();
      if (width === 320 && !pt) {
        await languageButton.click();
        await language.getByRole("radio", { name: /Portugu/ }).click();
        await page.getByRole("tab", { name: "Perfil", exact: true }).waitFor();
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.getByRole("tab", { name: "Perfil", exact: true }).waitFor();
        await page.getByRole("button", { name: /^Idioma:/ }).click();
        await page.getByRole("radiogroup", { name: "Idioma" }).getByRole("radio", { name: /English|Inglês/ }).click();
      }
      if (width !== 360) {
        await page.goto(`${base}/events/create`, { waitUntil: "domcontentloaded" });
        await assertDurationGrid(page, width, pt);
      }
    } finally {
      await context.close();
    }
  }
}

async function assertSavedEventsRefresh(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const center = { longitude: 24.9, latitude: 59.45 };
  let searchCenter;
  try {
    await context.addInitScript((center) => {
      localStorage.setItem("happengo.locale", "en");
      localStorage.setItem("happengo.discover-tour", "seen");
      if (!sessionStorage.getItem("test-viewport")) {
        localStorage.setItem("happengo.last-map-view", JSON.stringify({ center, zoom: 12 }));
        sessionStorage.setItem("test-viewport", "true");
      }
    }, center);
    const page = await context.newPage();
    prepare(page);
    await page.route("https://photon.komoot.io/api/**", (route) => {
      const url = new URL(route.request().url());
      searchCenter = { longitude: Number(url.searchParams.get("lon")), latitude: Number(url.searchParams.get("lat")) };
      return route.fulfill({
        json: { features: [{ geometry: { coordinates: [center.longitude, center.latitude] }, properties: { name: "Test Square" } }] },
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    });
    await page.goto(base, { waitUntil: "domcontentloaded" });
    await page.getByTestId("tour-create").waitFor();
    await page.locator(".maplibregl-ctrl-zoom-in").click();
    await page.waitForFunction(() => {
      const view = JSON.parse(localStorage.getItem("happengo.last-map-view") ?? "null");
      return view?.zoom >= 12.9 && Math.abs(view.center.longitude - 24.9) < 0.001;
    });
    const mapMarker = (title) => page.locator(`.maplibregl-marker[aria-label^="${title}"]`);
    for (const [title, unlisted] of [["Viewport public event", false], ["Viewport unlisted event", true]]) {
      await page.getByTestId("tour-create").click();
      await page.getByRole("button", { name: "Create an event", exact: true }).click();
      await page.getByRole("textbox", { name: "Event name" }).fill(title);
      const tagPicker = page.getByTestId("event-create-tags");
      const tagOptions = page.getByTestId("event-create-tag-options");
      assert(await tagPicker.getAttribute("aria-expanded") === "false", "The tag picker opened by default.");
      assert(!(await tagOptions.isVisible()), "Unselected tags were shown on the basic form.");
      await tagPicker.click();
      await tagOptions.getByRole("checkbox", { name: "Music", exact: true }).click();
      await tagPicker.click();
      await tagOptions.getByText(/^Music/).waitFor();
      assert(await tagOptions.getByRole("checkbox").count() === 0, "The collapsed summary still shows tag options.");
      if (unlisted) {
        await page.getByTestId("event-create-advanced").click();
        await page.getByRole("button", { name: "Who can find this event?", exact: true }).click();
        await page.getByRole("button", { name: "Unlisted", exact: true }).click();
      }
      const location = page.getByTestId("event-create-location");
      await location.getByTestId("event-create-map").waitFor();
      assert(await location.locator(".maplibregl-marker").count() === 0, "Create picked a pin automatically.");
      await location.getByRole("combobox").fill("Test Square");
      await location.getByRole("button", { name: "Test Square" }).click();
      const address = location.getByRole("combobox");
      await location.locator(".maplibregl-marker").waitFor();
      await address.fill("");
      await location.locator(".maplibregl-marker").waitFor({ state: "hidden" });
      await address.fill("Test Square");
      await location.getByRole("button", { name: "Test Square" }).click();
      await address.fill("Test Square, 1500");
      await location.locator(".maplibregl-marker").waitFor();
      assert(searchCenter && Math.abs(searchCenter.longitude - center.longitude) < 0.002 &&
        Math.abs(searchCenter.latitude - center.latitude) < 0.002, "Create search did not inherit the Discover camera.");
      if (!unlisted) {
        await page.getByTestId("event-create-advanced").click();
        const chooser = page.waitForEvent("filechooser");
        await page.getByRole("button", { name: "Add photo", exact: true }).click();
        await (await chooser).setFiles({ name: "event-photo.png", mimeType: "image/png",
          buffer: readFileSync(resolve(appRoot, "public/icon-512.png")) });
        await page.getByText("Photos · 1/10", { exact: true }).waitFor();
      }
      await page.getByRole("button", { name: "Create event", exact: true }).click();
      if (!unlisted) await page.getByTestId("event-photo-gallery").waitFor();
      await page.getByRole("button", { name: "More event actions" }).click();
      await page.getByRole("button", { name: "Share", exact: true }).waitFor();
      await page.getByRole("button", { name: "Edit event", exact: true }).waitFor();
      await page.getByText("Test Square, 1500", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Close", exact: true }).last().click();
      await page.getByTestId("tour-tabs").waitFor();
      if (unlisted) assert(await mapMarker(title).count() === 0, "An unlisted event appeared on Discover.");
      else await mapMarker(title).waitFor();
      await page.getByTestId("tour-list").click();
      const discover = page.getByTestId("tour-list-panel");
      await discover.getByText("Viewport public event", { exact: true }).waitFor();
      assert(await discover.getByText("Viewport unlisted event", { exact: true }).count() === 0, "An unlisted event appeared in the Discover list.");
      await page.getByRole("button", { name: "Close", exact: true }).last().click();
      await page.getByRole("tab", { name: "My Events", exact: true }).click();
      await page.getByText(title, { exact: true }).waitFor();
      await page.getByRole("tab", { name: "Discover", exact: true }).click();
    }
  } finally {
    await context.close();
  }
}

async function captureTourShots(browser) {
  const safari = await webkit.launch();
  try {
    for (const colorScheme of ["light", "dark"]) {
      await captureTour(safari, {
        width: 375,
        height: 812,
        locale: "pt-BR",
        colorScheme,
        emptyViewport: colorScheme === "dark",
        prefix: `tour-375-pt-${colorScheme}`,
        steps: Array.from({ length: 9 }, (_, index) => index + 1),
        next: "Próximo",
        skip: "Pular tour",
        replay: "Ver tour de novo",
        profile: "Perfil",
        progress: (step) => `Passo ${step} de 9`,
      });
    }
    for (const colorScheme of ["light", "dark"]) {
      await captureTour(safari, {
        width: 390, height: 844, locale: "pt-BR", colorScheme,
        prefix: `tour-390-pt-${colorScheme}`, steps: [4, 6, 8, 9],
        next: "Próximo", skip: "Pular tour", replay: "Ver tour de novo", profile: "Perfil",
        progress: (step) => `Passo ${step} de 9`,
      });
    }
  } finally {
    await safari.close();
  }
  for (const [width, height, colorScheme] of [[1440, 900, "light"], [1440, 900, "dark"], [1024, 768, "dark"]]) {
    await captureTour(browser, {
      width, height, locale: "pt-BR", colorScheme,
      prefix: `tour-${width}-pt-${colorScheme}`, steps: [1, 3, 4, 6, 7, 8, 9],
      next: "Próximo", skip: "Pular tour", replay: "Ver tour de novo", profile: "Perfil",
      progress: (step) => `Passo ${step} de 9`,
    });
  }
}
async function assertWelcomePinSettles(page) {
  const selector = ".maplibregl-marker[data-tour-entrance]";
  const pin = page.locator(selector);
  await pin.waitFor({ timeout: 12_000 });
  await page.waitForFunction((markerSelector) => {
    const marker = document.querySelector(markerSelector);
    return marker && marker.getAnimations({ subtree: true }).length === 0;
  }, selector);
  assert(await pin.count() === 1 && await pin.isVisible(), "The welcome pin disappeared after the entrance.");
}

async function assertReducedMotionWelcome(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  try {
    prepare(page);
    await page.addInitScript(() => localStorage.setItem("happengo.locale", "en"));
    await page.goto(base, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Let’s discover" }).click();
    const pin = page.locator(".maplibregl-marker[data-tour-entrance]");
    await pin.waitFor();
    assert(await pin.evaluate((marker) => marker.getAnimations({ subtree: true }).length === 0),
      "Reduced motion should display a static welcome pin.");
    await page.getByRole("button", { name: "Skip tour" }).click();
    await pin.waitFor({ state: "detached" });
  } finally {
    await page.close();
  }
}

async function captureTour(browser, options) {
  const context = await browser.newContext({
    viewport: { width: options.width, height: options.height },
    colorScheme: options.colorScheme,
    isMobile: options.width < 768,
    hasTouch: options.width < 768,
  });
  await context.addInitScript(({ locale, emptyViewport }) => {
    localStorage.setItem("happengo.locale", locale);
    if (emptyViewport) {
      localStorage.setItem("happengo.last-map-view", JSON.stringify({
        center: { latitude: 38.7223, longitude: -9.1393 }, zoom: 12,
      }));
    }
  }, { locale: options.locale, emptyViewport: Boolean(options.emptyViewport) });
  const page = await context.newPage();
  prepare(page);
  try {
    await page.goto(base, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.waitForSelector("canvas.maplibregl-canvas", { timeout: 45_000 });
    await page.getByRole("button", { name: "Vamos descobrir", exact: true }).click();
    await page.locator(`[data-testid="tour-progress-track"][aria-valuetext=${JSON.stringify(options.progress(1))}]`).waitFor({ timeout: 20_000 });
    if (!options.emptyViewport) {
      const list = await page.evaluate(() => fetch(
        "http://localhost:5080/v1/events?bbox=24.6,59.3,25.0,59.6&timeZoneId=Europe%2FTallinn",
      ).then((response) => response.json()));
      assert(list.items?.some(({ title }) => title === "Harbour choir"), "Expected API fixtures in the tour viewport.");
    }
    let nextPosition;
    for (let step = 1; step <= 9; step += 1) {
      await page.locator(`[data-testid="tour-progress-track"][aria-valuetext=${JSON.stringify(options.progress(step))}]`).waitFor();
      const bubble = page.getByTestId("tour-bubble");
      const heading = bubble.getByRole("heading");
      if (step === 9) assert(await heading.textContent() === "Você já pode explorar!", "The tour should end with an affirmation.");
      const titleColor = await heading.evaluate((node) => getComputedStyle(node).color);
      assert(titleColor === "rgb(255, 255, 255)", `Expected a white tour title, got ${titleColor}.`);
      assert(await bubble.evaluate((node) => getComputedStyle(node).backgroundColor) === "rgb(21, 21, 21)",
        "The tutorial cards should all use the same dark surface.");
      assert(await bubble.getByText(options.progress(step), { exact: true }).count() === 0,
        "The numeric tour progress should be hidden.");
      const footer = bubble.getByTestId("tour-footer");
      const track = footer.getByTestId("tour-progress-track");
      assert(await track.locator(":scope > *").count() === 9, "Expected nine tour progress segments.");
      assert(await footer.evaluate((node) => {
        const track = node.querySelector('[data-testid="tour-progress-track"]').getBoundingClientRect();
        const primary = node.querySelector('[role="button"]').getBoundingClientRect();
        const footer = node.getBoundingClientRect();
        return track.bottom <= primary.y && primary.left >= footer.left && primary.right <= footer.right;
      }), "Expected centered tour progress and primary action in the footer.");
      if (step === 5) {
        const actions = footer.getByRole("button");
        assert(JSON.stringify(await actions.allTextContents()) === JSON.stringify([options.next, "Voltar", "Pular tour"]),
          "The details lesson should put Next above the secondary controls.");
        const [next, back, skip] = await actions.evaluateAll((nodes) => nodes.map((node) => {
          const { bottom, top, left, width, height } = node.getBoundingClientRect();
          return { bottom, top, left, width, height };
        }));
        assert(next.bottom <= back.top && back.top === skip.top && back.left < skip.left &&
          next.width >= back.width + skip.width && back.height >= 44 && skip.height >= 44,
        "Details navigation lacks room for the primary and secondary actions.");
        assert(await footer.evaluate((node) => getComputedStyle(node).backgroundColor === "rgba(0, 0, 0, 0)"),
          "The details footer should share the tutorial surface.");
        const segments = await track.locator(":scope > *").evaluateAll((nodes) => nodes.map((node) => {
          const style = getComputedStyle(node);
          return [style.height, style.backgroundColor];
        }));
        assert(segments.every(([height, color], index) => height === "3px" &&
          color === (index < 5 ? "rgb(255, 118, 40)" : "rgb(86, 86, 86)")), "Details progress colors or height are incorrect.");
      }
      if (step < 9 && step !== 5) {
        const actions = footer.getByRole("button");
        const labels = step === 1 ? [options.next, "Pular tour"] : ["Voltar", options.next, "Pular tour"];
        assert(JSON.stringify(await actions.allTextContents()) === JSON.stringify(labels),
          "Tour controls should be ordered Back, Next, Skip tour.");
        const positions = await actions.evaluateAll((nodes) => nodes.map((node) => {
          const { x, y } = node.getBoundingClientRect();
          return { x, y };
        }));
        assert(positions.every((position) => Math.abs(position.y - positions[0].y) <= 1),
          "Tour controls wrapped onto multiple rows.");
        const next = positions[step === 1 ? 0 : 1];
        if (nextPosition) assert(Math.abs(next.x - nextPosition.x) <= 1 && Math.abs(next.y - nextPosition.y) <= 1,
          `The Next button moved at step ${step}: ${JSON.stringify({ previous: nextPosition, current: next })}.`);
        nextPosition = next;
      }
      if (step === 1) await assertWelcomePinSettles(page);
      if (step === 2) {
        assert(await page.getByTestId("tour-pinch-hand").count() === 2, "Zoom should show two pointing hands.");
        await page.waitForFunction(() => {
          const [left, right] = document.querySelectorAll('[data-testid="tour-pinch-hand"]');
          return left && right && Number(getComputedStyle(left).opacity) > 0.6 &&
            right.getBoundingClientRect().x - left.getBoundingClientRect().x > 72;
        });
      }
      if (step === 9) {
        assert(await footer.getByRole("button").count() === 1, "The final tutorial card should have one action.");
        if (options.width === 375) {
          await page.setViewportSize({ width: 320, height: options.height });
          await page.waitForFunction(() => {
            const button = document.querySelector('[data-testid="tour-footer"] [role="button"]');
            if (!button) return false;
            const bounds = button.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(button);
            const label = range.getBoundingClientRect();
            return bounds.left >= 0 && bounds.right <= innerWidth && bounds.bottom <= innerHeight &&
              label.left >= bounds.left - 1 && label.right <= bounds.right + 1;
          });
          await page.setViewportSize({ width: options.width, height: options.height });
        }
      }
      const ring = page.getByTestId("tour-spotlight");
      await ring.waitFor({ timeout: 12_000 });
      const rect = await ring.boundingBox();
      assert(rect && rect.x >= 7 && rect.y >= 7 &&
        rect.x + rect.width <= options.width - 7 &&
        rect.y + rect.height <= options.height - 7,
      `Spotlight is outside the viewport at step ${step}: ${JSON.stringify(rect)}.`);
      const visible = {
        "tour-preview": step === 4,
        "tour-details": step === 5,
        "filters-panel": false,
        "tour-list-panel": false,
        "tour-create-form": false,
      };
      for (const [id, shown] of Object.entries(visible)) {
        await page.getByTestId(id).waitFor({ state: shown ? "visible" : "hidden" });
      }
      await delay(320);
      if (step === 3) {
        assert(await page.getByTestId("tour-example-label").count() === 0, "Sample labels should not cover the pins.");
        assert(await ring.evaluate((node) => getComputedStyle(node).borderTopWidth) === "0px", "A box still outlines the sample pin.");
        await shot(page, `${options.prefix}-pins.png`);
      }
      if (step === 3) {
        const highlighted = page.locator(".maplibregl-marker[data-tour-highlight]");
        await highlighted.waitFor();
        assert((await highlighted.getAttribute("aria-label"))?.startsWith("Música ao vivo"),
          "The selected marker should identify the event shown in step four.");
        assert(await page.locator(".maplibregl-marker[data-tour-marker]").count() >= 3,
          "The marker lesson should show three sample pins.");
        await page.waitForFunction(() => {
          const selected = document.querySelector("[data-tour-highlight]")?.getBoundingClientRect();
          const supporting = [...document.querySelectorAll("[data-tour-marker]:not([data-tour-highlight])")];
          return selected && supporting.length === 2 &&
            supporting.every((pin) => pin.getBoundingClientRect().top < selected.top);
        });
        assert(await highlighted.evaluate((pin) => pin.getAnimations({ subtree: true })
          .some((animation) => animation.effect.getTiming().iterations === Infinity)), "The selected pin should keep pulsing.");
      }
      if (step === 4) {
        const card = page.getByTestId("tour-preview");
        for (const text of ["EVENTO", "Música ao vivo", "Hoje, às 18h30 · Parque central", "Uma noite de música, boas conversas e diversão. Venha participar!", "Ver evento"]) {
          await card.getByText(text, { exact: true }).waitFor();
        }
        await page.getByTestId("tour-selected-pin-arrow").waitFor();
        assert(await page.locator(".maplibregl-marker[data-tour-marker]").count() >= 3, "The preview replaced the sample markers.");
        assert(await page.getByRole("heading", { name: "Veja uma prévia do evento!", exact: true }).isVisible(), "The preview heading was not updated.");
        assert(await card.evaluate((node) => !node.querySelector("img")), "The tutorial preview should have no photo.");
      }
      if (step === 5) {
        const details = page.getByTestId("tour-details");
        await details.getByRole("heading", { name: "Música ao vivo", exact: true }).waitFor();
        await details.getByTestId("tour-detail-waves").waitFor();
        for (const text of ["Vida noturna", "Música", "Uma noite de música, boas conversas e diversão. Venha participar!", "Hoje, às 18h30", "Parque central"]) {
          await details.getByText(text, { exact: true }).waitFor();
        }
        await bubble.getByText("Toque no cartão de prévia para abrir a página completa do evento e descobrir todos os detalhes.", { exact: true }).waitFor();
        await assertTourCard(page, options);
        if (options.width === 375 && options.colorScheme === "dark") {
          await page.setViewportSize({ width: 320, height: 568 });
          await assertTourCard(page, options);
          await shot(page, "tour-320-step-5.png");
          await page.setViewportSize({ width: options.width, height: options.height });
          await bubble.getByRole("button", { name: "Voltar", exact: true }).click();
          await bubble.getByRole("heading", { name: "Veja uma prévia do evento!", exact: true }).waitFor();
          await bubble.getByRole("button", { name: options.next, exact: true }).click();
          await details.getByTestId("tour-detail-waves").waitFor();
          await page.waitForFunction(() => {
            const cover = document.querySelector('[data-testid="tour-detail-cover"]')?.getBoundingClientRect();
            const ring = document.querySelector('[data-testid="tour-spotlight"]')?.getBoundingClientRect();
            return cover?.height === 100 && ring && ring.left <= cover.left && ring.right >= cover.right;
          });
        }
      }
      if (step === 6) {
        assert(await bubble.evaluate((node) => window.innerHeight - node.getBoundingClientRect().bottom < 36),
          "The search tour card should sit at the bottom.");
        await page.waitForFunction(() => [...document.querySelectorAll('input[role="combobox"]')].some((input) => input.value === "Tartu"));
      }
      if (step === 7) assert(await page.getByTestId("filters-panel").count() === 0, "Filters should have only one tour phase.");
      if (step === 8 && options.width < 768) {
        await bubble.getByText(/Toque em \+/).waitFor();
      }
      if (options.steps.includes(step)) await shot(page, `${options.prefix}-step-${step}.png`);
      if ([3, 4, 7, 8].includes(step)) {
        const target = page.getByTestId("tour-target-action");
        if (options.width < 768) await target.tap();
        else await target.click();
      } else {
        const action = page.getByRole("button", { name: step === 9 ? "Explorar" : options.next, exact: true });
        if (step === 9) await assertTextFits(action.getByText("Explorar", { exact: true }), action);
        await action.click();
      }
    }
    assert(new URL(page.url()).pathname === "/", "Finishing the tour should leave the user on Discover.");
    await page.getByTestId("discover-tour").waitFor({ state: "hidden" });
    await page.locator(".maplibregl-marker[aria-label^='Happy hour com a galera!']").first().waitFor({ state: "hidden" });
    await page.getByRole("tab", { name: options.profile }).click();
    await page.getByRole("button", { name: options.replay }).waitFor();
    await delay(400);
    await shot(page, `${options.prefix}-profile.png`);
    if (options.width !== 375) await captureCreate(page, options);
    if (options.width === 1440 && options.colorScheme === "light") {
      await page.getByRole("button", { name: "Fechar", exact: true }).last().click();
      await page.getByRole("button", { name: /^Filtros/ }).click();
      const apply = page.getByRole("button", { name: "Aplicar filtros" });
      const readToday = () => page.getByRole("checkbox", { name: /^Hoje/ }).evaluate((chip) => getComputedStyle(chip).backgroundColor);
      const beforeReplay = await readToday();
      await apply.click();
      await page.getByRole("tab", { name: options.profile }).click();
      await page.getByRole("button", { name: options.replay }).click();
      await page.getByRole("button", { name: "Vamos descobrir", exact: true }).click();
      for (let step = 1; step <= 7; step += 1) {
        await page.locator(`[data-testid="tour-progress-track"][aria-valuetext=${JSON.stringify(options.progress(step))}]`).waitFor();
        if (step < 7) await page.getByRole("button", { name: options.next }).click();
      }
      await page.keyboard.press("Escape");
      await page.getByTestId("discover-tour").waitFor({ state: "hidden" });
      await page.getByRole("button", { name: /^Filtros/ }).click();
      const afterReplay = await readToday();
      assert(afterReplay === beforeReplay, `The selected Today chip changed after tour replay: ${beforeReplay} → ${afterReplay}.`);
    }
  } catch (error) {
    await shot(page, `${options.prefix}-failure.png`).catch(() => {});
    throw error;
  } finally {
    await context.close();
  }
}

function intersects(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

async function assertTourCard(page, options) {
  const section = page.getByTestId("tour-details");
  const shell = section.locator("xpath=ancestor::*[@data-popup-placement]");
  const wide = options.width >= 768;
  assert(await shell.getAttribute("data-popup-placement") === (wide ? "dialog" : "sheet"), "Unexpected tour popup placement.");
  if (!wide) {
    await page.waitForFunction(() => {
      const details = document.querySelector('[data-testid="tour-details"]')?.getBoundingClientRect();
      const bubble = document.querySelector('[data-testid="tour-bubble"]')?.getBoundingClientRect();
      return details && bubble && details.bottom <= bubble.top && bubble.bottom <= innerHeight;
    });
    return;
  }
  await page.waitForFunction(() => {
    const ring = document.querySelector('[data-testid="tour-spotlight"]')?.getBoundingClientRect();
    const bubble = document.querySelector('[data-testid="tour-bubble"]')?.getBoundingClientRect();
    return ring && bubble && (bubble.bottom <= ring.top || bubble.top >= ring.bottom || bubble.right <= ring.left);
  });
  const dialog = await shell.boundingBox();
  const ring = await page.getByTestId("tour-spotlight").boundingBox();
  const bubble = await page.getByTestId("tour-bubble").boundingBox();
  assert(dialog && ring && bubble && Math.abs(dialog.x + dialog.width / 2 - options.width / 2) < 3 &&
    !intersects(dialog, bubble), `Desktop tutorial dialog or tooltip is misplaced at the details step: ${JSON.stringify({ dialog, ring, bubble })}.`);
  for (const testId of ["discover-kind", "tour-results"]) {
    const chrome = await page.getByTestId(testId).first().boundingBox();
    assert(!chrome || (!intersects(chrome, ring) && !intersects(chrome, bubble)), `${testId} overlaps the details step.`);
  }
  const title = section.getByTestId("tour-card-title");
  const titleBox = await title.boundingBox();
  assert(titleBox && titleBox.x >= ring.x && titleBox.y >= ring.y &&
    titleBox.x + titleBox.width <= ring.x + ring.width && titleBox.y + titleBox.height <= ring.y + ring.height &&
    await title.evaluate((node) => node.scrollWidth <= node.clientWidth), "The highlighted title is clipped.");
}

async function captureCreate(page, options) {
  await page.goto(`${base}/events/create`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await assertDurationGrid(page, options.width, options.locale === "pt-BR");
  const schedule = page.getByText(options.locale === "pt-BR" ? "Agendar para depois" : "Schedule for later", { exact: true });
  const wide = options.width >= 1024;
  const shell = page.locator(`[data-popup-placement="${wide ? "dialog" : "sheet"}"]`);
  const box = await shell.boundingBox();
  assert(box && (!wide || (box.width >= 880 && Math.abs(box.x + box.width / 2 - options.width / 2) < 3)), "Create did not open in the expected shell.");
  const fields = await page.getByTestId("event-create-fields").boundingBox();
  const location = await page.getByTestId("event-create-location").boundingBox();
  assert(fields && location && (wide ? location.x >= fields.x + fields.width && Math.abs(location.y - fields.y) < 3
    : Math.abs(location.x - fields.x) < 3 && location.y >= fields.y + fields.height), "Create columns are not arranged as expected.");
  for (const type of ["date", "time"]) {
    const input = page.locator(`input[type="${type}"]`).first();
    await input.waitFor();
    assert(await input.inputValue(), `Create ${type} has no value.`);
    const field = await input.boundingBox();
    assert(field && field.width >= (type === "date" ? 144 : 110) && field.x >= box.x && field.x + field.width <= box.x + box.width,
      `Create ${type} field is clipped: ${JSON.stringify(field)}.`);
  }
  if (wide) {
    const later = await schedule.boundingBox();
    assert(later && later.height < 25, "Schedule for later wraps in the desktop form.");
  }
  await page.locator('input[type="time"]').last().scrollIntoViewIfNeeded();
  const footer = await page.getByTestId("event-create-footer").boundingBox();
  assert(footer && footer.y >= 0 && footer.y + footer.height <= options.height - 6,
    `The create footer is outside the safe area: ${JSON.stringify(footer)}.`);
  await shot(page, `${options.prefix}-create.png`);
}

async function assertPhotoFreeEventDetails(browser, appUrl, event) {
  for (const [width, height] of [[320, 568], [375, 667], [1440, 900]]) {
    for (const [locale, colorScheme] of [["pt-BR", "dark"], ["en", "light"], ["et", "dark"], ["et", "light"]]) {
      const context = await browser.newContext({
        viewport: { width, height }, colorScheme, isMobile: width < 768, hasTouch: width < 768,
      });
      try {
        await context.addInitScript((language) => {
          localStorage.setItem("happengo.locale", language);
          localStorage.setItem("happengo.discover-tour", "seen");
        }, locale);
        const title = locale === "et" ? "Öömuusikafestivali ettevalmistusõhtu" : event.title;
        await mockDetailRequests(context, appUrl, {
          ...event, title, tags: ["Nightlife", "Music"],
        }, { noCoverPhoto: true });
        const page = await context.newPage();
        prepare(page);
        await page.goto(`${appUrl}${liveEventPath}?shareToken=${unlistedToken}`);
        const waves = page.getByTestId("event-detail-waves");
        const card = page.getByTestId("event-detail-card");
        await waves.waitFor();
        await card.getByText(title, { exact: true }).waitFor();
        assert(await page.getByTestId("event-photo-gallery").count() === 0, "A photo gallery appeared without photos.");
        const cover = await waves.boundingBox();
        assert(cover && cover.height === (height < 680 ? 144 : 180), "The no-photo cover has the wrong height.");
        assert(await card.evaluate((node) => {
          const title = node.querySelector('[data-testid="event-detail-title"]');
          const chips = node.querySelector('[data-testid="event-detail-chips"]');
          const facts = node.querySelector('[data-testid="event-detail-facts"]');
          const box = node.getBoundingClientRect();
          const contained = (item) => {
            const rect = item.getBoundingClientRect();
            return rect.width > 0 && rect.left >= box.left && rect.right <= box.right &&
              rect.top >= box.top && rect.bottom <= box.bottom && item.scrollWidth <= item.clientWidth + 1;
          };
          return title && chips?.querySelectorAll('[data-testid="event-detail-tag"]').length === 2 &&
            facts?.children.length > 0 &&
            [title, chips, facts, ...chips.children, ...facts.children].every(contained) &&
            title.getBoundingClientRect().bottom <= chips.getBoundingClientRect().top &&
            chips.getBoundingClientRect().bottom <= facts.getBoundingClientRect().top &&
            document.documentElement.scrollWidth <= innerWidth;
        }), `Event facts, chips or title overflow or overlap at ${width}px (${locale}, ${colorScheme}).`);
        await shot(page, `event-waves-${width}-${locale}-${colorScheme}.png`);
        await card.getByTestId("event-detail-facts").scrollIntoViewIfNeeded();
      } finally {
        await context.close();
      }
    }
  }
}

async function captureEventDetails(browser, event) {
  const authPort = port + 1;
  const authBase = `http://127.0.0.1:${authPort}`;
  appOrigins.add(authBase);
  const authServer = await serveE2eExport(appRoot, authPort, false);
  try {
    await assertPhotoFreeEventDetails(browser, authBase, event);
    const importContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    try {
      await importContext.addInitScript(() => {
        localStorage.setItem("happengo.locale", "pt-BR");
        localStorage.setItem("happengo.discover-tour", "seen");
      });
      const sourceUrl = "https://example.org/programacao";
      const organiserName = "Coletivo cultural";
      const sourceLicense = "Licença aberta para divulgação com atribuição, conforme os termos publicados no portal cultural.";
      const description = "Programação cultural aberta ao público.";
      await mockDetailRequests(importContext, authBase, {
        ...event, imported: true, visibility: "public", sourceName: "Portal cultural", sourceUrl, organiserName, sourceLicense, description,
        externalUrl: sourceUrl, hostUserId: null, hostDisplayName: null, hostVerified: false,
        commentsEnabled: false, photosEnabled: false, photos: [], photoCount: 0,
      }, { noCoverPhoto: true });
      const page = await importContext.newPage();
      prepare(page);
      await page.goto(`${authBase}${liveEventPath}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
      const source = page.getByRole("link", { name: /Fonte: Portal cultural/ });
      await source.waitFor({ timeout: 45_000 });
      assert(await page.getByText("Evento importado", { exact: true }).count() === 0, "The import badge should stay hidden.");
      assert(await source.getAttribute("href") === sourceUrl, "Imported event did not link back to its source.");
      const license = page.getByLabel(sourceLicense, { exact: true });
      await license.waitFor();
      assert(await license.textContent() === `${sourceLicense.slice(0, 79)}…`, "The source license was not shortened.");
      assert(await source.evaluate((link, { organiserName, description, sourceLicense }) => {
        const card = link.closest('[data-testid="event-detail-card"]');
        const text = (value) => [...card.querySelectorAll("div, span")].find((node) =>
          node.childElementCount === 0 && node.textContent === value);
        const facts = card.querySelector('[data-testid="event-detail-facts"]');
        const license = [...card.querySelectorAll("[aria-label]")].find((node) => node.getAttribute("aria-label") === sourceLicense);
        const order = [text(organiserName), text(description), facts, link, license];
        return order.every((node, index) => node && (!index ||
          (order[index - 1].compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)));
      }, { organiserName, description, sourceLicense }), "Imported attribution did not follow the expected order.");
    } finally {
      await importContext.close();
    }
    for (const [width, height, colorScheme] of [
      [1440, 900, "light"], [1440, 900, "dark"], [1024, 768, "dark"], [390, 844, "light"], [390, 844, "dark"],
    ]) {
      const prefix = `detail-${width}-pt-${colorScheme}`;
      const context = await browser.newContext({ viewport: { width, height }, colorScheme, isMobile: width < 768, hasTouch: width < 768 });
      try {
        await context.addInitScript(() => {
          localStorage.setItem("happengo.locale", "pt-BR");
          localStorage.setItem("happengo.discover-tour", "seen");
          Object.defineProperty(navigator, "clipboard", { value: {
            writeText: async (text) => sessionStorage.setItem("fixture-copied-link", text),
          } });
        });
        const page = await context.newPage();
        prepare(page);
        await mockDetailRequests(context, authBase, event);
        const eventUrl = `${authBase}${liveEventPath}?shareToken=${unlistedToken}`;
        await page.goto(eventUrl, { waitUntil: "domcontentloaded", timeout: 120_000 });
        const card = page.locator("[data-popup-placement]");
        await card.getByText(event.title, { exact: true }).waitFor({ timeout: 45_000 });
        assert(await card.getAttribute("data-popup-placement") === (width >= 768 ? "dialog" : "sheet"),
          `Wrong detail placement at ${width}px.`);
        const box = await card.boundingBox();
        assert(box && (width < 768 || Math.abs(box.x + box.width / 2 - width / 2) <= 2),
          `The detail dialog is off-center at ${width}px.`);
        const signIn = card.getByRole("button", { name: "Entrar", exact: true });
        await signIn.waitFor();
        assert(await signIn.count() === 1, "Expected exactly one sign-in button in event detail.");
        const comment = card.getByText("Ensaio aberto para todos.");
        await comment.waitFor();
        await card.getByRole("button", { name: "Mais ações do evento" }).click();
        await card.getByRole("button", { name: "Compartilhar", exact: true }).click();
        await card.getByText("Link do evento copiado", { exact: true }).waitFor();
        await card.getByText("Qualquer pessoa com este link pode ver o evento.", { exact: true }).waitFor();
        assert(await page.evaluate(() => sessionStorage.getItem("fixture-copied-link")) === eventUrl, "The copied unlisted link lost its token.");
        await shot(page, `${prefix}-share-toast.png`);
        await signIn.scrollIntoViewIfNeeded();
        await shot(page, `${prefix}-signed-out-unlisted.png`);
        await signIn.click();
        const join = card.getByRole("button", { name: "Participar do evento", exact: true });
        await join.waitFor();
        assert(page.url() === eventUrl, "Sign-in lost the unlisted event link.");
        await card.getByRole("button", { name: "Mais ações do evento" }).click();
        const reportEvent = card.getByRole("button", { name: "Denunciar", exact: true }).first();
        assert(await reportEvent.evaluate((button) => {
          const facts = button.closest('[data-testid="event-detail-card"]')?.querySelector('[data-testid="event-detail-facts"]');
          return facts && Boolean(button.compareDocumentPosition(facts) & Node.DOCUMENT_POSITION_FOLLOWING);
        }), "The event report action should appear near the header before the event facts.");
        const mark = card.getByRole("button", { name: "Tenho interesse", exact: true });
        const unmark = card.getByRole("button", { name: "Remover interesse", exact: true });
        const counts = (number) => card.getByText(
          `0 pessoas participando · ${number === 1 ? "1 pessoa interessada" : "0 pessoas interessadas"}`, { exact: true },
        );
        await counts(0).waitFor();
        await mark.click();
        await counts(1).waitFor();
        await card.getByText("Interesse registrado", { exact: true }).waitFor();
        await unmark.scrollIntoViewIfNeeded();
        await shot(page, `${prefix}-interested.png`);
        await unmark.click();
        await counts(0).waitFor();
        await card.getByText("Interesse removido", { exact: true }).waitFor();
        const cover = card.locator('img[src*="icon-512.png"]').first();
        await cover.waitFor();
        await cover.evaluate((node) => node.scrollIntoView({ block: "start" }));
        const coverBox = await cover.boundingBox();
        assert(coverBox && coverBox.y + coverBox.height > box.y + 44 && coverBox.y < box.y + box.height,
          `The cover is not reachable at ${width}px.`);
        await shot(page, `${prefix}-cover.png`);
        await comment.evaluate((node) => node.scrollIntoView({ block: "end", inline: "nearest" }));
        const commentBox = await comment.boundingBox();
        assert(commentBox && commentBox.y >= box.y && commentBox.y + commentBox.height <= box.y + box.height + 1,
          `The first comment is clipped at ${width}px.`);
        await shot(page, `${prefix}.png`);
        await join.click();
        await card.getByText("Presença confirmada", { exact: true }).waitFor();
        await mark.waitFor({ state: "hidden" });
        const name = card.getByLabel("Seu nome nos comentários", { exact: true });
        await name.waitFor();
        await name.scrollIntoViewIfNeeded();
        const publish = card.getByRole("button", { name: "Publicar comentário" });
        await publish.click();
        const draft = card.getByLabel("Escreva um comentário");
        await draft.and(page.locator(":focus")).waitFor();
        await name.scrollIntoViewIfNeeded();
        await shot(page, `${prefix}-name-prompt.png`);
        await name.fill("Ana Sá");
        await draft.fill("Até logo!");
        await publish.click();
        await card.getByText("Até logo!", { exact: true }).waitFor();
        await card.getByText("Ana Sá", { exact: true }).waitFor();
        await shot(page, `${prefix}-comments.png`);

        // A fresh document has no in-memory Auth0 session.
        await page.goto(`${authBase}${incidentPath}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
        await card.getByText("Entre para votar ou denunciar este incidente.", { exact: true }).waitFor();
        assert(await card.getByRole("button", { name: "Entrar", exact: true }).count() === 1, "Expected one incident sign-in.");
        assert(await card.getByText("Entre para denunciar", { exact: true }).count() === 0, "Incident showed a report-only sign-in.");
        await shot(page, `${prefix}-incident-signed-out.png`);
      } finally {
        await context.close();
      }
    }
  } finally {
    await authServer.close();
  }
}

async function mockDetailRequests(context, appUrl, event, { noCoverPhoto = false } = {}) {
  const mockIssuer = "https://login.happengo.app";
  await context.route(`${mockIssuer}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/.well-known/openid-configuration") return route.fulfill({ json: {
      authorization_endpoint: `${mockIssuer}/authorize`, token_endpoint: `${mockIssuer}/oauth/token`,
    }, headers: { "Access-Control-Allow-Origin": "*" } });
    if (url.pathname === "/authorize") {
      const redirect = new URL(appUrl);
      redirect.searchParams.set("code", "fixture-code");
      redirect.searchParams.set("state", url.searchParams.get("state"));
      return route.fulfill({ status: 302, headers: { location: redirect.href } });
    }
    return route.fulfill({ json: { access_token: "fixture-access", token_type: "Bearer", expires_in: 3600 },
      headers: { "Access-Control-Allow-Origin": "*" } });
  });

  let attending = false;
  let interested = false;
  let displayName = null;
  const attendance = () => ({ status: attending ? "attending" : "none", attendingCount: attending ? 1 : 0 });
  const profile = () => ({ id: "fixture-user", displayName, shareAttendanceWithFriends: true, isModerator: false });
  const comments = [{
    id: "fixture-comment", authorUserId: "fixture-author", authorDisplayName: "Bruno", authorPhotoUrl: null, body: "Ensaio aberto para todos.",
    createdAt: new Date().toISOString(), phase: "during", canDelete: false,
  }];
  await context.route("http://localhost:5080/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization,content-type",
      "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    };
    const respond = (json, status = 200) => route.fulfill({ status, headers, json });
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (path === "/v1/events") return respond({ items: [event] });
    if (path === "/v1/incidents") return respond({ items: [] });
    if (path === `/v1${incidentPath}`) return respond({
      id: incidentPath.split("/").at(-1), category: "traffic_collision", description: "Incidente de teste",
      address: "Tallinn", isActive: true, isReporter: false, myVote: null,
      latitude: 59.437, longitude: 24.7536, createdAt: new Date().toISOString(),
      lastConfirmedAt: new Date().toISOString(), stillThereCount: 1, goneCount: 0,
    });
    if (path === `/v1/events/shared/${unlistedToken}`) return respond({
      ...event, visibility: "unlisted", attendingCount: attending ? 1 : 0,
      interestedCount: interested ? 1 : 0, isInterested: interested,
      description: noCoverPhoto ? event.description : null, friendsGoing: null,
      coverPhotoUrl: noCoverPhoto ? null : `${appUrl}/icon-512.png`,
      photos: [], photoCount: 0, canUploadPhotos: false,
    });
    // A best-effort analytics failure must not open the sign-in prompt.
    if (path === `/v1${liveEventPath}/views` && method === "POST") return respond({}, 401);
    if (path === `/v1${liveEventPath}`) return event.imported ? respond(event) : respond({}, 404);
    const queryToken = url.searchParams.get("shareToken") === unlistedToken;
    if (path === `/v1${liveEventPath}/comments` && method === "GET" && queryToken) return respond({ items: comments, nextCursor: null });
    if (await request.headerValue("authorization") !== "Bearer fixture-access") return respond({}, 401);
    if (path === `/v1${liveEventPath}/attendance/me` && queryToken) return respond(attendance());
    if (path === `/v1${liveEventPath}/interest` && queryToken && !attending && ["PUT", "DELETE"].includes(method)) {
      interested = method === "PUT";
      return route.fulfill({ status: 204, headers });
    }
    if (path === `/v1${liveEventPath}/attendance` && method === "POST" && request.postDataJSON().shareToken === unlistedToken) {
      attending = true;
      interested = false;
      return respond(attendance());
    }
    if (path === "/v1/me") return respond(profile());
    if (path === "/v1/me/display-name" && method === "PUT") {
      displayName = request.postDataJSON().displayName;
      return respond(profile());
    }
    if (path === `/v1${liveEventPath}/comments` && method === "POST" && attending && displayName && queryToken) {
      const comment = { ...comments[0], id: "new-comment", authorDisplayName: displayName,
        body: request.postDataJSON().body, canDelete: true };
      comments.unshift(comment);
      return respond(comment, 201);
    }
    return respond({}, 404);
  });
}

async function shot(page, name) {
  if (!screenshotDir) return;
  mkdirSync(screenshotDir, { recursive: true });
  await page.screenshot({ path: resolve(screenshotDir, name) });
}

async function assertPhotoPicker(page, width, pt, suffix) {
  await page.getByTestId("event-create-advanced").click();
  const title = page.getByText(pt ? "Fotos · 0/10" : "Photos · 0/10", { exact: true });
  await title.waitFor();
  await title.scrollIntoViewIfNeeded();
  await shot(page, `photo-picker-empty-${suffix}.png`);
  const add = page.getByRole("button", { name: pt ? "Adicionar foto" : "Add photo", exact: true });
  const image = readFileSync(resolve(appRoot, "public/icon-512.png"));
  const grid = page.getByTestId("event-photo-grid");
  const tiles = grid.getByTestId("event-photo-tile");
  for (const [amount, total] of [[4, 4], [6, 10]]) {
    const chooser = page.waitForEvent("filechooser");
    await add.click();
    await (await chooser).setFiles(Array.from({ length: amount }, (_, item) => ({
      name: `fixture-${item}.png`, mimeType: "image/png", buffer: image,
    })));
    await page.getByText(pt ? `Fotos · ${total}/10` : `Photos · ${total}/10`, { exact: true }).waitFor();
    assert(await tiles.count() === total, "Photo picker count did not match selected files.");
    const cells = await tiles.evaluateAll((elements) => elements.map((node) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return { x, y, width, height };
    }));
    const firstRow = cells.filter((cell) => Math.abs(cell.y - cells[0].y) <= 1);
    assert(firstRow.length === Math.min(total, width >= 480 ? 5 : 3), `Wrong photo picker layout at ${width}px.`);
    assert(cells.every((cell) => cell.width >= 72 && cell.height >= 72), `A photo tile is under 72px at ${suffix}: ${JSON.stringify(cells)}`);
    const remove = grid.getByRole("button", { name: pt ? "Excluir foto" : "Delete photo", exact: true }).first();
    const removeBox = await remove.boundingBox();
    assert(removeBox.width >= 44 && removeBox.height >= 44, "Photo removal target is too small.");
    await shot(page, `photo-picker-${total}-${suffix}.png`);
  }
  assert(await add.count() === 0 || await add.isDisabled(), "Photo picker allows adding at 10/10.");
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Photo picker overflows.");
}

async function captureModerationMetrics(browser) {
  for (const [width, height] of [[1440, 900], [390, 844], [360, 800], [320, 740]]) {
    for (const colorScheme of ["light", "dark"]) {
      for (const locale of width === 390 || width === 320 ? ["pt-BR", "en"] : ["pt-BR"]) {
        const pt = locale === "pt-BR";
        const context = await browser.newContext({ viewport: { width, height }, colorScheme, isMobile: width < 500, hasTouch: width < 500 });
        try {
          await context.addInitScript(({ locale }) => {
            localStorage.setItem("happengo.locale", locale);
            localStorage.setItem("happengo.discover-tour", "seen");
          }, { locale });
          const page = await context.newPage();
          prepare(page);
          const suffix = `${width}-${colorScheme}-${locale}`;
          const noOverflow = async (label) => {
            assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label} overflows at ${suffix}`);
          };

          await page.goto(`${base}/admin-stats?demoRole=moderator`, { waitUntil: "domcontentloaded" });
          const online = page.getByTestId("stats-online");
          await online.getByText("7", { exact: true }).waitFor();
          assert(await page.getByTestId("admin-day-bar").count() === 30, "Expected 30 Tallinn day bars.");
          await page.getByText("≤15m", { exact: true }).waitFor();
          await page.getByText(">6h", { exact: true }).waitFor();
          await page.getByText(pt ? "Denúncias em aberto por tipo" : "Open reports by target type", { exact: true }).waitFor();
          assert(await page.getByTestId("tour-tabs").count() === 0, "Admin stats showed the tab bar.");
          await noOverflow("Admin stats");
          await shot(page, `admin-stats-${suffix}.png`);

          await page.goto(`${base}/moderation`, { waitUntil: "domcontentloaded" });
          await page.getByText("This comment is awaiting review.", { exact: true }).waitFor();
          await page.getByText(pt ? "Ocultado automaticamente" : "Auto-hidden", { exact: true }).first().waitFor();
          assert(await page.getByTestId("tour-tabs").count() === 0, "Moderation showed the tab bar.");
          const reportedEvent = page.getByTestId("moderation-card-event-demo-event-1");
          const dismissLabel = pt ? "Dispensar denúncias" : "Dismiss reports";
          const dismiss = reportedEvent.getByRole("button", { name: dismissLabel, exact: true });
          assert(await dismiss.isDisabled(), "Moderation submitted without a reason.");
          assert((await dismiss.boundingBox()).height >= 44, "Moderation action target is too small.");
          await noOverflow("Moderation");
          await shot(page, `moderation-open-${suffix}.png`);
          const exerciseDismissal = width === 1440 && colorScheme === "light";
          if (exerciseDismissal) {
            await reportedEvent.getByRole("textbox", { name: new RegExp(`^${dismissLabel}`) }).fill("Reviewed");
            await dismiss.click();
            await reportedEvent.waitFor({ state: "hidden" });
          }
          const resolved = page.getByRole("button", { name: pt ? "Resolvidas" : "Resolved", exact: true });
          await resolved.click();
          if (exerciseDismissal) {
            await reportedEvent.waitFor();
            assert(await reportedEvent.getByText(pt ? "Ocultado automaticamente" : "Auto-hidden", { exact: true }).count() === 0,
              "Dismissal did not restore the reported event.");
          }
          await shot(page, `moderation-resolved-${suffix}.png`);

          await page.goto(`${base}/my-events`, { waitUntil: "domcontentloaded" });
          const hosted = page.getByRole("tab", { name: pt ? "Criados" : "Created", exact: true });
          const participated = page.getByRole("tab", { name: pt ? "Participei" : "Participated", exact: true });
          await hosted.waitFor();
          assert(await hosted.getAttribute("aria-selected") === "true", "Created is not selected by default.");
          assert((await hosted.boundingBox()).height >= 44 && (await participated.boundingBox()).height >= 44, "My Events segments are too small.");
          await page.getByText("Hosted photo recap", { exact: true }).waitFor();
          await shot(page, `my-events-created-${suffix}.png`);
          await participated.click();
          await page.getByText("Harbour photo recap", { exact: true }).waitFor();
          assert(await page.getByText("Hosted photo recap", { exact: true }).count() === 0, "Participated showed a hosted-only event.");
          await noOverflow("My Events");
          await shot(page, `my-events-participated-${suffix}.png`);
          await page.getByText("Harbour photo recap", { exact: true }).click();
          await page.getByTestId("event-photo-gallery").waitFor();
          await page.getByRole("button", { name: pt ? /Adicionar fotos/ : /Add photos/ }).waitFor();

          await page.goto(`${base}${liveEventPath}?demoRole=stranger`, { waitUntil: "domcontentloaded" });
          const gallery = page.getByTestId("event-photo-gallery");
          await gallery.waitFor();
          assert(await page.getByRole("button", { name: pt ? /Adicionar fotos/ : /Add photos/ }).count() === 0, "A stranger can add photos.");
          await noOverflow("Gallery");
          await shot(page, `event-gallery-${suffix}.png`);
          const galleryTrigger = width >= 768 ? (pt ? "Abrir galeria de fotos" : "Open photo gallery") : (pt ? "1 de 10" : "1 of 10");
          await gallery.getByRole("button", { name: galleryTrigger, exact: true }).first().click();
          const lightbox = page.getByTestId("event-photo-lightbox");
          await lightbox.getByRole("button", { name: pt ? "Denunciar foto" : "Report photo", exact: true }).waitFor();
          await lightbox.getByRole("button", { name: pt ? "Próxima" : "Next", exact: true }).click();
          await lightbox.getByText(pt ? "2 de 10" : "2 of 10", { exact: true }).waitFor();
          await lightbox.getByRole("button", { name: pt ? "10 de 10" : "10 of 10", exact: true }).click();
          await lightbox.getByText(pt ? "10 de 10" : "10 of 10", { exact: true }).waitFor();
          await shot(page, `event-lightbox-${suffix}.png`);
          await page.keyboard.press("Escape");
          await lightbox.waitFor({ state: "hidden" });

          if (width === 390 && locale === "en" && colorScheme === "light") {
            const recap = "/events/demo-past-attended";
            for (const [role, shouldUpload] of [["host", true], ["attending", true], ["interested", false], ["stranger", false], ["signed-out", false]]) {
              // The live public event stays readable for every demo role, and the recap is readable for attendees.
              const target = shouldUpload ? recap : liveEventPath;
              await page.goto(`${base}${target}?demoRole=${role}`, { waitUntil: "domcontentloaded" });
              await page.getByTestId("event-photo-gallery").waitFor();
              const add = page.getByRole("button", { name: /Add photos/ });
              if (shouldUpload) await add.waitFor();
              else assert(await add.count() === 0, `Add photos was visible for ${role}.`);
              await shot(page, `photo-role-${role}.png`);
            }
            await page.goto(`${base}${recap}?demoRole=attending&demoClock=after`, { waitUntil: "domcontentloaded" });
            await page.getByTestId("event-photo-gallery").waitFor();
            assert(await page.getByRole("button", { name: /Add photos/ }).count() === 0, "The upload window stayed open.");
          }

          await page.goto(`${base}/admin-stats?demoRole=stranger`, { waitUntil: "domcontentloaded" });
          await page.getByText(pt ? /modera/ : /moderator/i).last().waitFor();
          assert(await page.getByTestId("stats-online").count() === 0, "A non-moderator can see admin data.");

          if (colorScheme === "light") {
            await page.goto(`${base}/events/create?demoRole=host`, { waitUntil: "domcontentloaded" });
            await assertPhotoPicker(page, width, pt, suffix);
          }

          await page.goto(`${base}/profile?demoRole=host&demoSuspended=1`, { waitUntil: "domcontentloaded" });
          await page.getByText(pt ? /Sua conta está suspensa/ : /Your account is suspended/).waitFor();
          await shot(page, `suspended-profile-${suffix}.png`);
        } finally {
          await context.close();
        }
      }
    }
  }
}

async function assertProfiles(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    await context.addInitScript(() => {
      localStorage.setItem("happengo.locale", "en");
      localStorage.setItem("happengo.discover-tour", "seen");
    });
    const page = await context.newPage();
    prepare(page);
    await page.goto(`${base}${liveEventPath}?demoRole=attending`, { waitUntil: "domcontentloaded" });
    await page.getByRole("link", { name: /Demo Host/ }).click();
    await page.getByText("Upcoming events", { exact: true }).waitFor();
    assert(new URL(page.url()).searchParams.get("fromEvent") === liveEventPath.split("/").at(-1), "Host profile lost the source event.");
    await page.getByText("Restaurant", { exact: true }).waitFor();
    await page.getByRole("link", { name: /Harbour choir/ }).waitFor();
    for (const [width, height] of [[320, 740], [390, 844], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Profile overflows at ${width}px.`);
    }
    await page.getByRole("button", { name: "Report profile (photo, name or info)", exact: true }).click();
    await page.getByRole("button", { name: "Spam or scam", exact: true }).click();
    await page.getByText(/Thanks.*report/i).waitFor();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${base}/profile?demoRole=attending`, { waitUntil: "domcontentloaded" });
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Change photo", exact: true }).click();
    await (await chooser).setFiles({ name: "avatar.png", mimeType: "image/png",
      buffer: readFileSync(resolve(appRoot, "public/icon-512.png")) });
    await page.getByRole("button", { name: "Remove photo", exact: true }).waitFor();
    await page.goto(`${base}${liveEventPath}?demoRole=attending`, { waitUntil: "domcontentloaded" });
    const join = page.getByRole("button", { name: "Join event", exact: true });
    const composer = page.getByRole("textbox", { name: "Write a comment" });
    await join.or(composer).first().waitFor();
    if (await join.isVisible()) await join.click();
    await composer.fill("Profile avatar comment");
    await page.getByRole("button", { name: "Post comment", exact: true }).click();
    await page.getByText("Profile avatar comment", { exact: true }).waitFor();
    await page.getByRole("img", { name: /Demo User.*profile photo/i }).waitFor();
  } finally {
    await context.close();
  }
}

async function assertDesktopSearch(page, width, minimum, maximum = 520) {
  const input = page.getByRole("combobox", { name: /Search (for a place|places or events)/ });
  const box = await input.boundingBox();
  assert(box && box.width >= minimum - 1 && box.width <= maximum + 1,
    `Search at ${width}px measured ${box?.width}px (expected ${minimum}–${maximum}px).`);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    `Discover overflows horizontally at ${width}px.`);
  console.log(`Discover search at ${width}px: ${Math.round(box.width)}px`);
}

async function run() {
  const browser = await launchBrowser();
  const page = await browser.newPage();
  await page.addInitScript(() => {
    localStorage.setItem("happengo.locale", "en");
  });
  prepare(page);
  try {
    await openDiscover(page, 390, 844);
    await page.getByRole("heading", { name: "There’s always something happening!" }).waitFor();
    await page.getByRole("button", { name: "Let’s discover" }).click();
    assert(await page.evaluate(() => localStorage.getItem("happengo.discover-tour")) !== "seen", "Starting the tour marked it seen.");
    await page.getByTestId("discover-tour").waitFor({ timeout: 20_000 });
    await page.locator(`[data-testid="tour-progress-track"][aria-valuetext=${JSON.stringify("Step 1 of 9")}]`).waitFor();
    await page.getByRole("button", { name: "Next" }).click();
    await page.locator(`[data-testid="tour-progress-track"][aria-valuetext=${JSON.stringify("Step 2 of 9")}]`).waitFor();
    await page.getByRole("heading", { name: "Explore what’s around you!" }).waitFor();
    await page.getByRole("button", { name: "Back" }).click();
    await page.locator(`[data-testid="tour-progress-track"][aria-valuetext=${JSON.stringify("Step 1 of 9")}]`).waitFor();
    await assertWelcomePinSettles(page);
    await page.getByRole("button", { name: "Skip tour" }).click();
    await page.getByTestId("discover-tour").waitFor({ state: "hidden" });
    await page.reload({ waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.waitForSelector("canvas.maplibregl-canvas", { timeout: 45_000 });
    await page.waitForSelector(".maplibregl-marker", { timeout: 45_000 });
    await delay(600);
    assert(await page.getByTestId("discover-tour").count() === 0, "The tour showed again after Skip.");

    await assertReducedMotionWelcome(browser);
    await assertEscapeSkips(browser);
    await assertDismissibleMapHint(browser);
    await assertLocateFeedback(browser);
    await assertSimpleIncidentCreate(browser);
    await assertCompactWelcome(browser);
    await assertEstonianFilters(browser);

    const search = page.getByRole("combobox", { name: /Search (for a place|places or events)/ });
    await search.click();
    await search.fill("Kadriorg");
    assert((await search.inputValue()) === "Kadriorg", "The Discover search field did not accept text.");
    await search.fill("");

    await page.getByRole("button", { name: "List" }).click();
    await page.getByText(/Nearby reports and events/).waitFor();
    await page.locator("[data-tab-bar]").waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Close" }).first().click();
    await page.waitForSelector("canvas.maplibregl-canvas");

    await openFilters(page);
    await page.getByRole("button", { name: "Close filters" }).click();

    if (screenshotDir) {
      await openDiscover(page, 375, 812);
      await shot(page, "discover-map-375.png");
      await openFilters(page);
      await shot(page, "discover-filters-375.png");
      await page.getByRole("button", { name: "Close filters" }).click();
    }

    for (const [width, height, minimum] of [[1024, 768, 280], [1440, 900, 480]]) {
      await openDiscover(page, width, height);
      await assertDesktopSearch(page, width, minimum);
      await page.getByTestId("tour-list").click();
      await assertDesktopSearch(page, width, width === 1024 ? 240 : 280);
      await page.getByRole("combobox", { name: /Search (for a place|places or events)/ }).click();
      await page.getByRole("button", { name: "Close", exact: true }).first().click();
    }
    await openDiscover(page, 1440, 900);
    assert(await page.getByRole("radiogroup", { name: "Language" }).count() === 0, "The desktop toolbar contains a language picker.");
    await shot(page, "discover-map-1440.png");
    await openFilters(page);
    await shot(page, "discover-filters-1440.png");

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${base}${liveEventPath}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.getByText("Harbour choir", { exact: true }).waitFor({ timeout: 20_000 });
    await page.waitForSelector("[data-map-popup]");
    await page.waitForFunction(() => performance.getEntriesByType("resource").some((entry) => /openfreemap\.org.+\.(pbf|png|webp|jpg)/.test(entry.name)), { timeout: 15_000 }).catch(() => {});
    await delay(400);
    const scrim = await page.evaluate(() => {
      const popup = document.querySelector("[data-map-popup]");
      if (!popup) return false;
      return [...popup.querySelectorAll("div")].some((el) => {
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return rect.width > 200 && rect.height > 200 && style.backgroundColor.includes("0.45");
      });
    });
    assert(scrim, "The event popup scrim is missing.");
    assert(await page.locator("canvas.maplibregl-canvas").count() > 0, "The Discover map unmounted under the event popup.");
    await shot(page, "discover-event-popup-1440.png");
    const detailFixture = await page.evaluate((path) => fetch(`http://localhost:5080/v1${path}`)
      .then((response) => response.json()), liveEventPath);

    if (screenshotDir) {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(`${base}${liveEventPath}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
      await page.getByText("Harbour choir", { exact: true }).waitFor({ timeout: 20_000 });
      await page.waitForFunction(() => performance.getEntriesByType("resource").some((entry) => /openfreemap\.org.+\.(pbf|png|webp|jpg)/.test(entry.name)), { timeout: 15_000 }).catch(() => {});
      await shot(page, "discover-event-popup-375.png");
    }

    await page.getByRole("button", { name: "Close" }).last().click();
    await page.waitForSelector("canvas.maplibregl-canvas");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("tab", { name: "Profile" }).click();
    await page.getByRole("button", { name: "Replay tour" }).waitFor();
    for (const tab of ["Profile", "Friends", "My Events"]) {
      if (tab !== "Profile") await page.getByRole("tab", { name: tab, exact: true }).click();
      const popup = page.locator('[data-popup-placement="dialog"]').filter({
        has: page.getByText(tab, { exact: true }),
      });
      await popup.waitFor();
      const card = await popup.elementHandle();
      await page.waitForFunction((node) => {
        const { x, width } = node.getBoundingClientRect();
        return width > 0 && width <= 721 && Math.abs(x + width / 2 - document.documentElement.clientWidth / 2) <= 2;
      }, card);
      await card.dispose();
    }

    await assertSamePlaceEvents(browser);
    await captureCompactDiscover(browser);
    await assertSavedEventsRefresh(browser);
    await assertProfiles(browser);
    await captureTourShots(browser);
    await captureEventDetails(browser, detailFixture);
    await captureModerationMetrics(browser);
  } catch (error) {
    if (screenshotDir) await page.screenshot({ path: resolve(screenshotDir, "discover-e2e-failure.png") }).catch(() => {});
    throw error;
  } finally {
    await browser.close();
  }
}

let server;
try {
  if (!process.env.E2E_BASE_URL) server = await serveE2eExport(appRoot, port, true);
  await run();
  assert(cspErrors.size === 0, [...cspErrors].join("\n"));
  console.log("Discover map and filter regressions passed.");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (cspErrors.size > 0) console.error([...cspErrors].join("\n"));
  await server?.close();
}
