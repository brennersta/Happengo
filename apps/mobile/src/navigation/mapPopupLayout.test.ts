import { phoneLayoutWidth } from "@/map/discoverChrome";
import { mapPopupPanelWidth, mapPopupPlacement, mapPopupTabClearance } from "./mapPopupLayout";

test("phones use a tall sheet and desktop uses a side panel", () => {
  expect(mapPopupPlacement(320)).toBe("sheet");
  expect(mapPopupPlacement(375)).toBe("sheet");
  expect(mapPopupPlacement(430)).toBe("sheet");
  expect(mapPopupPlacement(phoneLayoutWidth - 1)).toBe("sheet");
  expect(mapPopupPlacement(phoneLayoutWidth)).toBe("panel");
  expect(mapPopupPlacement(1280)).toBe("panel");
  expect(mapPopupPanelWidth).toBe(480);
  expect(mapPopupTabClearance).toBeGreaterThanOrEqual(84);
});

test("uses centered dialogs only on wide web when explicitly requested", () => {
  expect(mapPopupPlacement(768, true, "tour")).toBe("dialog");
  expect(mapPopupPlacement(1023, true, "form")).toBe("panel");
  expect(mapPopupPlacement(1024, true, "form")).toBe("dialog");
  expect(mapPopupPlacement(1440, false, "form")).toBe("panel");
  expect(mapPopupPlacement(390, true, "tour")).toBe("sheet");
});

test("uses a detail dialog at the web breakpoint and preserves native placements", () => {
  expect(mapPopupPlacement(767, true, "detail")).toBe("sheet");
  expect(mapPopupPlacement(768, true, "detail")).toBe("dialog");
  expect(mapPopupPlacement(1024, true, "detail")).toBe("dialog");
  expect(mapPopupPlacement(768, false, "detail")).toBe("panel");
  expect(mapPopupPlacement(390, false, "detail")).toBe("sheet");
});
