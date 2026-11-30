import { isMapZoomTarget, webChromeCss, webViewportContent } from "./webViewport";

test("the web viewport locks page scale and covers the notch", () => {
  expect(webViewportContent).toBe("width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover");
});

test("web chrome keeps inputs at 16px and leaves pinch zoom to the map", () => {
  expect(webChromeCss).toContain("font-size: 16px");
  expect(webChromeCss).toContain("touch-action: manipulation");
  expect(webChromeCss).toContain("touch-action: none");
});

test("iOS page-zoom gestures are blocked outside the map", () => {
  const map = { closest: () => map };
  const button = { closest: () => null };
  expect(isMapZoomTarget(map as unknown as EventTarget)).toBe(true);
  expect(isMapZoomTarget(button as unknown as EventTarget)).toBe(false);
  expect(isMapZoomTarget(null)).toBe(false);
});
