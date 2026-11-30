import { popupPresence } from "./popupPresence";

test("map controls can tell when a popup is open", () => {
  expect(popupPresence.getSnapshot()).toBe(false);
  const closeFirst = popupPresence.mount();
  const closeSecond = popupPresence.mount();
  expect(popupPresence.getSnapshot()).toBe(true);
  closeFirst();
  expect(popupPresence.getSnapshot()).toBe(true);
  closeSecond();
  expect(popupPresence.getSnapshot()).toBe(false);
});
