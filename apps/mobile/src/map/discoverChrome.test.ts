import { discoverCreateLabelFits, discoverFrame, discoverSearchCollapsed, zoomNavigationInset } from "./discoverChrome";

const flush = { top: 0, right: 0, bottom: 0, left: 0 };

test("zoom controls sit above Locate me; the safe area is added in CSS env()", () => {
  expect(zoomNavigationInset()).toEqual({ right: 16, bottom: 140 });
});

test("the narrow header keeps Create and the search field when they fit", () => {
  const frame = discoverFrame(320, flush, false, false);
  if (typeof frame.toolbarTop === "number") expect(frame.toolbarTop).toBeGreaterThan(frame.chipHeight);
  else expect(frame.toolbarTop).toContain(`${12 + frame.chipHeight + 8}px`);
  expect(frame.contentWidth).toBe(296);
  expect(discoverCreateLabelFits(frame.contentWidth, "+ Criar")).toBe(true);
  expect(discoverCreateLabelFits(frame.contentWidth, "+ Create")).toBe(true);
  expect(discoverSearchCollapsed(frame.contentWidth)).toBe(false);
});

test("a notched 320px width collapses the search and the Create label before they overflow", () => {
  const frame = discoverFrame(320, { top: 47, right: 0, bottom: 34, left: 0 }, false, false);
  expect(frame.zoom.bottom).toBe(140);
  expect(frame.top === 59 || String(frame.top).includes("safe-area-inset-top")).toBe(true);
  expect(frame.locateBottom === 118 || String(frame.locateBottom).includes("safe-area-inset-bottom")).toBe(true);
  const tight = discoverFrame(320, { top: 0, right: 59, bottom: 0, left: 59 }, false, false);
  expect(discoverSearchCollapsed(tight.contentWidth)).toBe(true);
  expect(discoverCreateLabelFits(tight.contentWidth, "+ Criar")).toBe(false);
});
