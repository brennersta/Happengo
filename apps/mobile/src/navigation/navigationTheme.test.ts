import { DarkTheme, DefaultTheme } from "expo-router";
import { transparentNavigationTheme } from "./navigationTheme";

test("the root stack background stays transparent in light and dark", () => {
  const light = transparentNavigationTheme("light");
  const dark = transparentNavigationTheme("dark");

  expect(light.dark).toBe(false);
  expect(dark.dark).toBe(true);
  expect(light.colors.background).toBe("transparent");
  expect(dark.colors.background).toBe("transparent");
  expect(light.colors.primary).toBe(DefaultTheme.colors.primary);
  expect(dark.colors.card).toBe(DarkTheme.colors.card);
  expect(DefaultTheme.colors.background).toBe("rgb(242, 242, 242)");
  expect(DarkTheme.colors.background).not.toBe("transparent");
});
