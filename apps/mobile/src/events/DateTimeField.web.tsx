import { createElement, useEffect } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";

const styleId = "happengo-when-input-style";

function nunitoHref(): string {
  const base = document.querySelector("base")?.getAttribute("href") ?? "/";
  const path = base.startsWith("http") ? new URL(base).pathname : base;
  const prefix = path.endsWith("/") ? path : `${path}/`;
  return `${prefix}fonts/nunito-600-latin.woff2`;
}

function ensureWhenInputStyle(): void {
  if (typeof document === "undefined" || document.getElementById(styleId)) return;
  const style = document.createElement("style");
  style.id = styleId;
  style.textContent = `
@font-face {
  font-family: "Nunito";
  font-style: normal;
  font-weight: 600;
  font-display: swap;
  src: url("${nunitoHref()}") format("woff2");
}
.happengo-when-input {
  display: block;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  -webkit-appearance: none;
  appearance: none;
  text-align: left;
}
.happengo-when-input::-webkit-datetime-edit,
.happengo-when-input::-webkit-date-and-time-value {
  text-align: left;
  min-width: 0;
}
.happengo-when-input::-webkit-calendar-picker-indicator {
  cursor: pointer;
  margin-left: 4px;
}
`;
  document.head.appendChild(style);
}

/** en-GB and pt-BR both present day-first dates and 24-hour times. */
function clockLocale(language: string): string {
  return language === "pt-BR" ? "pt-BR" : "en-GB";
}

export function DateTimeField({ label, mode, value, onChange }: {
  label: string;
  mode: "date" | "time";
  value: string;
  onChange: (value: string) => void;
}) {
  const { i18n } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const stacked = useWindowDimensions().width < 360;
  useEffect(() => {
    ensureWhenInputStyle();
  }, []);
  return (
    <View style={[styles.whenCell, stacked && styles.whenCellStacked]}>
      <Text style={styles.label}>{label}</Text>
      {createElement("input", {
        className: "happengo-when-input",
        type: mode === "date" ? "date" : "time",
        lang: clockLocale(i18n.language),
        value,
        "aria-label": label,
        step: mode === "time" ? 60 : undefined,
        onChange: (event: { currentTarget: { value: string } }) => {
          const next = event.currentTarget.value;
          if (next) onChange(next);
        },
        style: {
          width: "100%",
          maxWidth: "100%",
          minWidth: 0,
          boxSizing: "border-box",
          WebkitAppearance: "none",
          appearance: "none",
          textAlign: "left",
          minHeight: 44,
          borderRadius: 10,
          border: `1px solid ${theme.line}`,
          backgroundColor: theme.surface,
          color: theme.ink,
          colorScheme: theme.scheme,
          accentColor: theme.primary,
          fontFamily: "Nunito, sans-serif",
          fontWeight: 600,
          fontSize: 16,
          padding: "8px 12px",
        },
      })}
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    whenCell: { flexGrow: 1, flexShrink: 1, flexBasis: "46%", minWidth: 0, maxWidth: "100%", gap: 6 },
    whenCellStacked: { flexBasis: "auto", width: "100%" },
    label: { color: theme.ink, fontSize: 13, fontWeight: "700" },
  });
}
