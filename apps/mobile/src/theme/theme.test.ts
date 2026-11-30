import { theme } from "./theme";

test("brand tokens use the Happengo coral and navy", () => {
  expect(theme.primary).toBe("#FF6B4A");
  expect(theme.navy).toBe("#14213D");
  expect(theme.brand).toBe(theme.primary);
  expect(theme.brandInk).toBe(theme.navy);
  expect(theme.gradient).toEqual([theme.primary, theme.primary]);
});
