import type { ViewStyle } from "react-native";

/**
 * Semantic colors for one scheme. Bright coral (`primary`) is for fills.
 * `primaryText` is the coral used for text, links, and focus rings.
 * See docs/adr/0013-color-palette.md for the WCAG ratios.
 */
export type Palette = {
  scheme: "light" | "dark";
  primary: string;
  primaryPressed: string;
  primaryHover: string;
  primarySubtle: string;
  onPrimary: string;
  primaryText: string;
  navy: string;
  onNavy: string;
  page: string;
  surface: string;
  surfaceRaised: string;
  disabledFill: string;
  disabledText: string;
  surfaceMuted: string;
  ink: string;
  muted: string;
  line: string;
  focus: string;
  scrim: string;
  success: string;
  successSubtle: string;
  warning: string;
  warningSubtle: string;
  danger: string;
  dangerSubtle: string;
  incident: string;
  onIncident: string;
  incidentSubtle: string;
  incidentText: string;
  incidentLine: string;
  liveAura: string;
  shadow: ViewStyle;
  brand: string;
  brandInk: string;
  card: string;
  chip: string;
  chipText: string;
  gradient: readonly [string, string];
  live: string;
  liveBg: string;
};

type PaletteInput = Omit<Palette, "scheme" | "brand" | "brandInk" | "card" | "chip" | "gradient" | "live" | "liveBg">;

function palette(scheme: Palette["scheme"], colors: PaletteInput): Palette {
  return {
    scheme,
    ...colors,
    brand: colors.primary,
    brandInk: colors.navy,
    card: colors.surface,
    chip: colors.surfaceMuted,
    gradient: [colors.primary, colors.primary],
    live: colors.success,
    liveBg: colors.successSubtle,
  };
}

const primary = "#FF7628";
const navy = "#14213D";

export const lightPalette: Palette = palette("light", {
  primary,
  primaryPressed: "#F36A1D",
  primaryHover: "#FF8D4D",
  primarySubtle: "#FFF2E8",
  onPrimary: "#151515",
  primaryText: "#A53C00",
  navy,
  onNavy: "#FFFFFF",
  page: "#F4F5F7",
  surface: "#FFFFFF",
  surfaceRaised: "#FFFFFF",
  disabledFill: "#E8EAF0",
  disabledText: "#414959",
  surfaceMuted: "#F1F3F6",
  ink: "#242424",
  muted: "#4A525C",
  line: "#E2E5EB",
  focus: "#A53C00",
  scrim: "rgba(20,33,61,0.45)",
  success: "#0F7A56",
  successSubtle: "#E5F7EF",
  warning: "#92400E",
  warningSubtle: "#FFF4D6",
  danger: "#A33333",
  dangerSubtle: "#FDECEC",
  incident: "#C2410C",
  onIncident: "#FFFFFF",
  incidentSubtle: "#FFF7ED",
  incidentText: "#9A3412",
  incidentLine: "#FED7AA",
  liveAura: "#18A879",
  shadow: {
    shadowColor: "#242424",
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  chipText: "#3E4651",
});

export const darkPalette: Palette = palette("dark", {
  primary,
  primaryPressed: "#F36A1D",
  primaryHover: "#FF8D4D",
  primarySubtle: "#38261B",
  onPrimary: "#151515",
  primaryText: "#FFAA72",
  navy,
  onNavy: "#FFFFFF",
  page: "#151515",
  surface: "#242424",
  surfaceRaised: "#292929",
  disabledFill: "#3A4152",
  disabledText: "#D3D9E3",
  surfaceMuted: "#292929",
  ink: "#FFFFFF",
  muted: "#D0D0D0",
  line: "#404040",
  focus: "#FFAA72",
  scrim: "rgba(0,0,0,0.62)",
  success: "#7DDEA8",
  successSubtle: "#143028",
  warning: "#F6C56B",
  warningSubtle: "#3A2C14",
  danger: "#F0A8A4",
  dangerSubtle: "#3A1C1C",
  incident: "#C2410C",
  onIncident: "#FFFFFF",
  incidentSubtle: "#2A211C",
  incidentText: "#FDBA74",
  incidentLine: "#C2410C",
  liveAura: "#18A879",
  shadow: {
    shadowColor: "#000000",
    shadowOpacity: 0.4,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  chipText: "#E8ECF1",
});

export function paletteFor(scheme: string | null | undefined): Palette {
  return scheme === "dark" ? darkPalette : lightPalette;
}

/** Light palette. React screens should read `useTheme()` so they follow the system scheme. */
export const theme = lightPalette;

export const textSize = { caption: 14, body: 16, control: 16, title: 20 } as const;

export const typography = {
  heading: { fontFamily: "HappengoNunito", fontSize: 24, lineHeight: 30 },
  progress: { fontFamily: "HappengoNunito", fontSize: 16, lineHeight: 22 },
  control: { fontSize: textSize.control, fontWeight: "700" as const, lineHeight: 22 },
  bodyWeb: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
};

export const wideLayoutWidth = 960;

/** Web focus ring. Outline does not change layout. */
export function focusRing(color: string): ViewStyle {
  return {
    outlineColor: color,
    outlineStyle: "solid",
    outlineWidth: 2,
    outlineOffset: 2,
  } as ViewStyle;
}
