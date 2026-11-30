import { DarkTheme, DefaultTheme, type Theme } from "expo-router";

/**
 * The root stack paints `colors.background` on the screen behind `contentStyle`.
 * That default grey covers the persistent Discover map. Popups bring their own scrim.
 */
export function transparentNavigationTheme(scheme: "light" | "dark"): Theme {
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      background: "transparent",
    },
  };
}
