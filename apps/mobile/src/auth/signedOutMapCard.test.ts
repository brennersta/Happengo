import { phoneLayoutWidth } from "@/map/discoverChrome";
import { signedOutCardPlacement, signedOutDialogWidth, signedOutTabClearance } from "./signedOutMapCard";

test("phones use a sheet above the tab bar and desktop uses a 400px dialog", () => {
  expect(signedOutCardPlacement(320)).toBe("sheet");
  expect(signedOutCardPlacement(375)).toBe("sheet");
  expect(signedOutCardPlacement(430)).toBe("sheet");
  expect(signedOutCardPlacement(phoneLayoutWidth - 1)).toBe("sheet");
  expect(signedOutCardPlacement(phoneLayoutWidth)).toBe("dialog");
  expect(signedOutCardPlacement(1280)).toBe("dialog");
  expect(signedOutDialogWidth).toBe(400);
  expect(signedOutTabClearance).toBeGreaterThanOrEqual(84);
});
