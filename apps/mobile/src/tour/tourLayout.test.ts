import { choosePinBox, frameMapHole, holeFor, roundedCutout, spotlightPad, spotlightRadius } from "./tourLayout";
import { clampTourStep, isDiscoverPath, tourStep, tourStepCount } from "./tourSteps";

const screen = { width: 375, height: 812 };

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
  expect(tourStepCount()).toBe(9);
  expect(tourStep(0)).toMatchObject({ id: "welcome", target: "map", index: 0 });
  expect(tourStep(2)).toMatchObject({ id: "pins", target: "pin" });
  expect(tourStep(8)).toMatchObject({ id: "finish", target: "map" });
  expect(clampTourStep(-3)).toBe(0);
  expect(clampTourStep(40)).toBe(8);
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
