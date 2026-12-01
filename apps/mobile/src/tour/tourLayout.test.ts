import { choosePinBox, frameMapHole, holeFor, placeBubble, placeBubbleBeside, roundedCutout, spotlightPad, spotlightRadius } from "./tourLayout";
import { clampTourStep, isDiscoverPath, tourStep, tourStepCount } from "./tourSteps";

const screen = { width: 375, height: 812 };
const safe = { top: 20, right: 12, bottom: 24, left: 12 };

test("the spotlight stays inside the screen and pads the control", () => {
  expect(holeFor({ x: 10, y: 40, width: 44, height: 44 }, 6, screen)).toEqual({ x: 8, y: 34, width: 52, height: 56 });
  expect(holeFor({ x: -20, y: 790, width: 80, height: 80 }, 8, screen).width).toBeLessThanOrEqual(screen.width);
  const clipped = holeFor({ x: 350, y: 790, width: 80, height: 80 }, 8, screen);
  expect(clipped.x + clipped.width).toBeLessThanOrEqual(screen.width);
  expect(clipped.y + clipped.height).toBeLessThanOrEqual(screen.height);
  expect(spotlightPad("map")).toBe(0);
  const framed = frameMapHole({ x: 0, y: 0, width: 375, height: 812 }, screen);
  expect(framed.y).toBeGreaterThanOrEqual(104);
  expect(framed.x + framed.width).toBe(375 - 8);
  expect(framed.y + framed.height).toBeLessThanOrEqual(812 - 96);
  const desktop = frameMapHole({ x: 0, y: 0, width: 1280, height: 800 }, { width: 1280, height: 800 });
  expect(desktop.y).toBeGreaterThanOrEqual(200);
  expect(desktop.y + desktop.height).toBe(800 - 90);
  expect(spotlightPad("search")).toBeGreaterThan(0);
});

test("the bubble sits below a top control and above a bottom control", () => {
  const bubble = { width: 320, height: 240 };
  const below = placeBubble({
    hole: { x: 40, y: 48, width: 280, height: 44 },
    screen,
    bubble,
    safe,
  });
  expect(below.y).toBeGreaterThan(48 + 44);
  expect(below.x).toBeGreaterThanOrEqual(safe.left);
  expect(below.x + bubble.width).toBeLessThanOrEqual(screen.width - safe.right);

  const above = placeBubble({
    hole: { x: 20, y: 740, width: 335, height: 56 },
    screen,
    bubble,
    safe,
  });
  expect(above.y + bubble.height).toBeLessThanOrEqual(740);
  expect(above.y).toBeGreaterThanOrEqual(safe.top);
});

test("a wide desktop bubble stays inside the safe area", () => {
  const desktop = { width: 1280, height: 800 };
  const bubble = { width: 360, height: 260 };
  const placed = placeBubble({
    hole: { x: 1100, y: 24, width: 48, height: 48 },
    screen: desktop,
    bubble,
    safe: { top: 16, right: 16, bottom: 16, left: 16 },
  });
  expect(placed.x + bubble.width).toBeLessThanOrEqual(desktop.width - 16);
  expect(placed.y).toBeGreaterThan(24);
});

test("the nearest real pin is preferred over a cluster", () => {
  const map = { x: 0, y: 0, width: 375, height: 812 };
  const chosen = choosePinBox([
    { cluster: true, box: { x: 180, y: 400, width: 40, height: 40 } },
    { cluster: false, box: { x: 20, y: 20, width: 36, height: 46 } },
    { cluster: false, box: { x: 160, y: 390, width: 36, height: 46 } },
  ], map);
  expect(chosen).toEqual({ x: 160, y: 390, width: 36, height: 46 });
  const fallback = choosePinBox([], map);
  expect(fallback).toBeNull();
  expect(choosePinBox([], null)).toBeNull();
});

test("tour steps stay in range on Discover only", () => {
  expect(tourStepCount()).toBe(14);
  expect(tourStep(0)).toMatchObject({ id: "welcome", target: "map", index: 0 });
  expect(tourStep(2)).toMatchObject({ id: "pins", target: "pin" });
  expect(tourStep(8)).toMatchObject({ id: "results", target: "results" });
  expect(tourStep(13)).toMatchObject({ id: "tabs", target: "tabs" });
  expect(clampTourStep(-3)).toBe(0);
  expect(clampTourStep(40)).toBe(13);
  expect(isDiscoverPath("/")).toBe(true);
  expect(isDiscoverPath("/index")).toBe(true);
  expect(isDiscoverPath("/profile")).toBe(false);
});

test("the SVG hole uses the same clamped radius as the ring", () => {
  const hole = { x: 8, y: 10, width: 20, height: 16 };
  expect(spotlightRadius(hole)).toBe(8);
  expect(roundedCutout(hole, 375, 812)).toBe(
    "M0 0H375V812H0Z M16 10H20Q28 10 28 18V18Q28 26 20 26H16Q8 26 8 18V18Q8 10 16 10Z",
  );
});

test("centers the tooltip under a desktop dialog when the safe area has room", () => {
  const hole = { x: 420, y: 235, width: 600, height: 335 };
  const placement = placeBubble({
    hole, screen: { width: 1440, height: 900 }, bubble: { width: 360, height: 195 },
    safe: { top: 12, right: 12, bottom: 12, left: 12 },
  });
  expect(placement).toEqual({ x: 540, y: 582 });
});

test.each([[1440, 900], [1024, 768]])("places Apply beside the filter panel at %ix%i", (width, height) => {
  const avoid = { x: width - 360, y: 0, width: 360, height };
  const hole = { x: avoid.x + 12, y: height - 90, width: 336, height: 56 };
  const bubble = placeBubbleBeside({ hole, avoid, screen: { width, height }, bubble: { width: 360, height: 250 }, safe });
  expect(bubble).not.toBeNull();
  expect(bubble!.x).toBeGreaterThanOrEqual(safe.left);
  expect(bubble!.x + bubble!.width).toBeLessThan(avoid.x);
  expect(bubble!.y).toBeGreaterThanOrEqual(safe.top);
  expect(bubble!.y + bubble!.height).toBe(hole.y + hole.height);
});

test("shrinks the bubble where possible and returns null below 220 px", () => {
  const hole = { x: 268, y: 400, width: 130, height: 44 };
  const options = { hole, screen, safe, bubble: { width: 360, height: 250 } };
  expect(placeBubbleBeside({ ...options, avoid: { ...hole, x: 248 } })).toMatchObject({ x: 12, width: 220 });
  expect(placeBubbleBeside({ ...options, avoid: { ...hole, x: 247 } })).toBeNull();
});
