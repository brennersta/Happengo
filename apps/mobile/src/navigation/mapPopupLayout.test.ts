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
