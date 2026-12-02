import { previewPlacement } from "./previewPlacement";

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
