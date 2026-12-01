/**
 * Phone-width regression for the Discover map and filter sheet.
 * Starts the demo web app, then checks that map pins render and the filter
 * sheet can be tapped. Set SCREENSHOT_DIR to also save 375 and 1280 shots.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, webkit } from "playwright";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.E2E_PORT ?? 8095);
const base = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${port}`;
const screenshotDir = process.env.SCREENSHOT_DIR;
const liveEventPath = "/events/00000000-0000-4000-8000-000000000001";
const require = createRequire(import.meta.url);
const workerSource = readFileSync(require.resolve("maplibre-gl/dist/maplibre-gl-worker.mjs"));

if (!process.env.E2E_BASE_URL && process.platform !== "win32") {
  const { execSync } = await import("node:child_process");
  try {
    const pids = execSync("ps -eo pid,cmd", { encoding: "utf8" })
      .split("\n")
      .filter((line) => line.includes(`expo start --web --port ${port}`) && !line.includes("ps -eo"))
      .map((line) => line.trim().split(/\s+/)[0]);
    for (const pid of pids) process.kill(Number(pid), "SIGKILL");
  } catch {
    // Nothing was listening.
  }
}

const child = process.env.E2E_BASE_URL
  ? null
  : spawn(process.execPath, [require.resolve("expo/bin/cli"), "start", "--web", "--port", String(port)], {
      cwd: appRoot,
      env: {
        ...process.env,
        CI: "1",
        EXPO_NO_TELEMETRY: "1",
        EXPO_PUBLIC_DEMO_MODE: "true",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

let serverLog = "";
child?.stdout.on("data", (chunk) => {
  serverLog += chunk.toString();
});
child?.stderr.on("data", (chunk) => {
  serverLog += chunk.toString();
});

function stopServer() {
  if (!child || child.killed) return;
  child.kill("SIGTERM");
}

async function waitForServer() {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (child && child.exitCode != null) {
      throw new Error(`Expo exited ${child.exitCode} before the server was ready.\n${serverLog.slice(-2000)}`);
    }
    try {
      const response = await fetch(base);
      if (response.ok) return;
    } catch {
      // Metro is still booting.
    }
    await delay(500);
  }
  throw new Error(`Timed out waiting for ${base}.\n${serverLog.slice(-2000)}`);
}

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

async function prepare(page) {
  await page.route("**/maplibre-gl-worker.mjs", (route) => {
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: workerSource,
    });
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

async function assertEscapeSkips(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(() => {
    localStorage.setItem("happengo.locale", "en");
  });
  const page = await context.newPage();
  await prepare(page);
  try {
    await page.goto(base, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.getByText("Step 1 of 14").waitFor({ timeout: 20_000 });
    await page.keyboard.press("Escape");
    await page.getByTestId("discover-tour").waitFor({ state: "hidden" });
    await page.reload({ waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.waitForSelector("canvas.maplibregl-canvas", { timeout: 45_000 });
    await delay(600);
    assert(await page.getByTestId("discover-tour").count() === 0, "Escape did not keep the tour skipped.");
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
        steps: Array.from({ length: 14 }, (_, index) => index + 1),
        next: "Próximo",
        skip: "Pular tour",
        replay: "Ver tour de novo",
        profile: "Perfil",
        progress: (step) => `Passo ${step} de 14`,
      });
    }
  } finally {
    await safari.close();
  }
  await captureTour(browser, {
    width: 1280,
    height: 800,
    locale: "en",
    colorScheme: "light",
    prefix: "tour-1280",
    steps: [1, 4, 8, 10, 12, 13, 14],
    next: "Next",
    skip: "Skip tour",
    replay: "Replay tour",
    profile: "Profile",
    progress: (step) => `Step ${step} of 14`,
  });
}
async function captureTour(browser, options) {
  const context = await browser.newContext({
    viewport: { width: options.width, height: options.height },
    colorScheme: options.colorScheme,
    isMobile: options.width === 375,
    hasTouch: options.width === 375,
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
  await prepare(page);
  try {
    await page.goto(base, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.waitForSelector("canvas.maplibregl-canvas", { timeout: 45_000 });
    await page.getByText(options.progress(1)).waitFor({ timeout: 20_000 });
    for (let step = 1; step <= 14; step += 1) {
      await page.getByText(options.progress(step)).waitFor();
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
        "tour-apply": step === 8,
        "tour-list-panel": step === 10,
        "tour-create-form": step === 12 || step === 13,
      };
      for (const [id, shown] of Object.entries(visible)) {
        await page.getByTestId(id).waitFor({ state: shown ? "visible" : "hidden" });
      }
      await delay(180);
      if (step === 3 && options.emptyViewport) {
        await page.locator(".maplibregl-marker[aria-label^='Exemplo']").waitFor();
      }
      if (options.steps.includes(step)) await shot(page, `${options.prefix}-step-${step}.png`);
      if ([3, 4, 7, 8, 9, 11].includes(step)) {
        const target = page.getByTestId("tour-target-action");
        if (options.width === 375) await target.tap();
        else await target.click();
      } else {
        await page.getByRole("button", { name: options.next }).click();
      }
    }
    await page.getByTestId("discover-tour").waitFor({ state: "hidden" });
    if (options.emptyViewport) {
      await page.locator(".maplibregl-marker[aria-label^='Exemplo']").waitFor({ state: "hidden" });
    }
    await page.getByRole("tab", { name: options.profile }).click();
    await page.getByRole("button", { name: options.replay }).waitFor();
    await delay(400);
    await shot(page, `${options.prefix}-profile.png`);
    if (options.width === 1280) {
      await page.getByRole("tab", { name: "Discover" }).click();
      const apply = await openFilters(page);
      const readToday = () => page.getByRole("checkbox", { name: /^Today/ }).getAttribute("aria-checked");
      const beforeReplay = await readToday();
      assert(beforeReplay === "true", `Today should be selected before replay, got ${beforeReplay}.`);
      await apply.click();
      await page.getByRole("tab", { name: "Profile" }).click();
      await page.getByRole("button", { name: options.replay }).click();
      for (let step = 1; step <= 8; step += 1) {
        await page.getByText(options.progress(step)).waitFor();
        if (step < 8) await page.getByRole("button", { name: options.next }).click();
      }
      await page.getByTestId("tour-apply").waitFor();
      await page.keyboard.press("Escape");
      await page.getByTestId("discover-tour").waitFor({ state: "hidden" });
      await page.getByTestId("tour-apply").waitFor({ state: "hidden" });
      await page.getByRole("button", { name: /^Filters/ }).click();
      const afterReplay = await readToday();
      assert(afterReplay === beforeReplay, `Today changed after tour replay: ${beforeReplay} → ${afterReplay}.`);
    }
  } catch (error) {
    await shot(page, `${options.prefix}-failure.png`).catch(() => {});
    throw error;
  } finally {
    await context.close();
  }
}

async function shot(page, name) {
  if (!screenshotDir) return;
  mkdirSync(screenshotDir, { recursive: true });
  await page.screenshot({ path: resolve(screenshotDir, name) });
}

async function run() {
  await waitForServer();
  const browser = await launchBrowser();
  const page = await browser.newPage();
  await page.addInitScript(() => {
    localStorage.setItem("happengo.locale", "en");
  });
  await prepare(page);
  try {
    await openDiscover(page, 390, 844);
    await page.getByTestId("discover-tour").waitFor({ timeout: 20_000 });
    await page.getByText("Step 1 of 14").waitFor();
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByText("Step 2 of 14").waitFor();
    await page.getByRole("button", { name: "Back" }).click();
    await page.getByText("Step 1 of 14").waitFor();
    await page.getByRole("button", { name: "Skip tour" }).click();
    await page.getByTestId("discover-tour").waitFor({ state: "hidden" });
    await page.reload({ waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.waitForSelector("canvas.maplibregl-canvas", { timeout: 45_000 });
    await page.waitForSelector(".maplibregl-marker", { timeout: 45_000 });
    await delay(600);
    assert(await page.getByTestId("discover-tour").count() === 0, "The tour showed again after Skip.");

    await assertEscapeSkips(browser);

    const search = page.getByRole("combobox", { name: "Search for a place" });
    await search.click();
    await search.fill("Kadriorg");
    assert((await search.inputValue()) === "Kadriorg", "The Discover search field did not accept text.");
    await search.fill("");

    await page.getByRole("button", { name: "List" }).click();
    await page.getByText(/Nearby reports and events/).waitFor();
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

    await openDiscover(page, 1280, 800);
    await shot(page, "discover-map-1280.png");
    await openFilters(page);
    await shot(page, "discover-filters-1280.png");

    await page.setViewportSize({ width: 1280, height: 800 });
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
    await shot(page, "discover-event-popup-1280.png");

    if (screenshotDir) {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(`${base}${liveEventPath}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
      await page.getByText("Harbour choir", { exact: true }).waitFor({ timeout: 20_000 });
      await page.waitForFunction(() => performance.getEntriesByType("resource").some((entry) => /openfreemap\.org.+\.(pbf|png|webp|jpg)/.test(entry.name)), { timeout: 15_000 }).catch(() => {});
      await shot(page, "discover-event-popup-375.png");
    }

    await page.getByRole("button", { name: "Close" }).last().click();
    await page.waitForSelector("canvas.maplibregl-canvas");
    await page.getByRole("tab", { name: "Profile" }).click();
    await page.getByRole("button", { name: "Replay tour" }).waitFor();

    await captureTourShots(browser);
  } catch (error) {
    if (screenshotDir) await page.screenshot({ path: resolve(screenshotDir, "discover-e2e-failure.png") }).catch(() => {});
    throw error;
  } finally {
    await browser.close();
  }
}

try {
  await run();
  console.log("Discover map and filter regressions passed.");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  stopServer();
  await delay(300);
  child?.kill("SIGKILL");
}
