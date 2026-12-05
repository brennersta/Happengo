import { livePreviewPlacement, previewPinHeight, previewPlacement } from "./previewPlacement";

test("keeps a pin near the top below the search header", () => {
  const box = previewPlacement({ x: 20, y: 30 }, { width: 320, height: 640 }, 300, 64, 12);
  expect(box.top).toBe(64);
  expect(box.left).toBe(8);
});

test("uses all space down to the safe bottom when tabs are hidden", () => {
  const box = previewPlacement({ x: 180, y: 600 }, { width: 360, height: 640 }, 900, 64, 12);
  expect(box.top).toBe(64);
  expect(box.top + box.maxHeight).toBe(628);
});

test("keeps the arrow attached when the preview fits below the pin", () => {
  const box = livePreviewPlacement({ x: 180, y: 120 }, { width: 360, height: 640 }, 360, 64, 12);
  expect(box.panY).toBe(0);
  expect(box.showArrow).toBe(true);
  expect(box.arrowAboveCard).toBe(true);
  expect(box.arrowTop + 7 - Math.sqrt(2) * 7).toBeCloseTo(120);
});

test("requests only enough pan to fit the preview above the pin", () => {
  const box = livePreviewPlacement({ x: 180, y: 380 }, { width: 360, height: 640 }, 360, 64, 12);
  expect(box.panY).toBeCloseTo(90.669);
  expect(box.showArrow).toBe(false);
  const moved = livePreviewPlacement({ x: 180, y: 380 + box.panY }, { width: 360, height: 640 }, 360, 64, 12);
  expect(moved.panY).toBeCloseTo(0);
  expect(Math.abs(moved.arrowTop + 7 + Math.sqrt(2) * 7 - (380 + box.panY - previewPinHeight))).toBeLessThan(1);
});

test("hides the arrow when the content is taller than the usable map", () => {
  const box = livePreviewPlacement({ x: 180, y: 600 }, { width: 360, height: 640 }, 900, 64, 12);
  expect(box).toMatchObject({ top: 64, maxHeight: 564, panY: 0, showArrow: false });
});
