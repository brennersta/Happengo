import { emptyDiscoverFilters } from "@/events/discoverFilters";
import {
  chromeHideDurationMs,
  chromeMotion,
  chromeRevealDelayMs,
  discoverChromeHidden,
  discoverCreateLabelFits,
  discoverFrame,
  discoverSearchCollapsed,
  phoneFilterBadgeVisible,
  phoneMapChrome,
  locateControlBottom,
  tabBarOffset,
  tabPillHeight,
  phoneZoomControlHeight,
  zoomNavigationInset,
} from "./discoverChrome";

const flush = { top: 0, right: 0, bottom: 0, left: 0 };

test("zoom controls sit above Locate me; the safe area is added in CSS env()", () => {
  expect(zoomNavigationInset()).toEqual({ right: 20, bottom: locateControlBottom + 44 + 12 });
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
  expect(frame.zoom.bottom).toBe(locateControlBottom + 44 + 12);
  expect(frame.top === 59 || String(frame.top).includes("safe-area-inset-top")).toBe(true);
  expect(frame.locateBottom === locateControlBottom + 34 || String(frame.locateBottom).includes("safe-area-inset-bottom")).toBe(true);
  const tight = discoverFrame(320, { top: 0, right: 59, bottom: 0, left: 59 }, false, false);
  expect(discoverSearchCollapsed(tight.contentWidth)).toBe(true);
  expect(discoverCreateLabelFits(tight.contentWidth, "+ Criar")).toBe(false);
});

test("phone chrome hides during a gesture and for 600ms after the map goes idle", () => {
  expect(chromeHideDurationMs).toBeGreaterThanOrEqual(150);
  expect(chromeHideDurationMs).toBeLessThanOrEqual(200);
  expect(chromeRevealDelayMs).toBe(600);
  expect(discoverChromeHidden({ mapInteracting: false, holdOpen: false, msSinceMoveEnd: null })).toBe(false);
  expect(discoverChromeHidden({ mapInteracting: true, holdOpen: false, msSinceMoveEnd: null })).toBe(true);
  expect(discoverChromeHidden({ mapInteracting: true, holdOpen: true, msSinceMoveEnd: 0 })).toBe(false);
  expect(discoverChromeHidden({ mapInteracting: false, holdOpen: true, msSinceMoveEnd: 0 })).toBe(false);
  expect(discoverChromeHidden({ mapInteracting: false, holdOpen: false, msSinceMoveEnd: 599 })).toBe(true);
  expect(discoverChromeHidden({ mapInteracting: false, holdOpen: false, msSinceMoveEnd: 600 })).toBe(false);
  expect(chromeMotion(false)).toEqual({ durationMs: chromeHideDurationMs, translate: true });
  expect(chromeMotion(true)).toEqual({ durationMs: chromeHideDurationMs, translate: false });
});

test("the phone filter dot tracks kind and filters that differ from the default", () => {
  expect(phoneFilterBadgeVisible("all", emptyDiscoverFilters)).toBe(false);
  expect(phoneFilterBadgeVisible("events", emptyDiscoverFilters)).toBe(true);
  expect(phoneFilterBadgeVisible("incidents", emptyDiscoverFilters)).toBe(true);
  expect(phoneFilterBadgeVisible("all", { ...emptyDiscoverFilters, happeningNow: true })).toBe(true);
  expect(phoneFilterBadgeVisible("all", { ...emptyDiscoverFilters, when: "today" })).toBe(true);
  expect(phoneFilterBadgeVisible("all", { ...emptyDiscoverFilters, tags: ["Music"] })).toBe(true);
});

test("phone floating buttons stack above zoom and clear the tab bar", () => {
  const web = phoneMapChrome(true);
  const native = phoneMapChrome(false);
  expect(web.locateBottom - (tabBarOffset + tabPillHeight)).toBe(16);
  expect(web.zoomBottom).toBe(web.locateBottom + 44 + 12);
  expect(web.createBottom).toBe(web.zoomBottom + phoneZoomControlHeight + 12);
  expect(web.toggleBottom).toBe(web.createBottom + 44 + 12);
  expect(native.createBottom).toBe(web.locateBottom + 44 + 12);
  expect(native.toggleBottom).toBe(native.createBottom + 44 + 12);
  expect(native.zoomHeight).toBe(0);
});
