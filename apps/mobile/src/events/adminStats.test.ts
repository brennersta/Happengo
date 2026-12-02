import { durationLabels, relativeBar } from "./adminStats";

test("scales empty and populated charts inside their tracks", () => {
  expect(relativeBar(0, 0)).toBe("0%");
  expect(relativeBar(2, 8)).toBe("25%");
  expect(relativeBar(8, 8)).toBe("100%");
  expect(relativeBar(9, 8)).toBe("100%");
});

test("matches the seven duration buckets used by the API", () => {
  expect(Object.values(durationLabels)).toEqual(["≤15m", "≤30m", "≤1h", "≤2h", "≤4h", "≤6h", ">6h"]);
});
