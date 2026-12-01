import { coverResize, maxCoverBytes, validCoverSize } from "./coverPhotoGeometry";

test("sizes the long edge without upscaling small covers", () => {
  expect(coverResize(3000, 1200)).toEqual({ width: 1600 });
  expect(coverResize(700, 2600)).toEqual({ height: 1600 });
  expect(coverResize(1200, 900)).toBeNull();
});

test("accepts nonempty compressed images through the exact size limit", () => {
  expect(validCoverSize(maxCoverBytes)).toBe(true);
  expect(validCoverSize(maxCoverBytes + 1)).toBe(false);
  expect(validCoverSize(0)).toBe(false);
});
