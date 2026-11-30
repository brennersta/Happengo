import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { Platform, useColorScheme } from "react-native";
import { StatusBar } from "expo-status-bar";
import { paletteFor, type Palette } from "./theme";

const ThemeContext = createContext<Palette>(paletteFor("light"));

export function ThemeProvider({ children }: { children: ReactNode }) {
  const palette = paletteFor(useColorScheme());
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    document.documentElement.style.colorScheme = palette.scheme;
    document.documentElement.style.backgroundColor = palette.page;
  }, [palette]);
  return (
    <ThemeContext.Provider value={palette}>
      <StatusBar style={palette.scheme === "dark" ? "light" : "dark"} />
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): Palette {
  return useContext(ThemeContext);
}

export function useThemedStyles<T>(factory: (palette: Palette) => T): T {
  const palette = useTheme();
  return useMemo(() => factory(palette), [factory, palette]);
}

/** Navy wordmark on light surfaces, white wordmark on dark surfaces. */
export function wordmarkVariant(palette: Palette): "light" | "dark" {
  return palette.scheme === "dark" ? "light" : "dark";
}
