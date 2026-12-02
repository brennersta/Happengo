import { useState, type ReactNode } from "react";
import { LinearGradient } from "expo-linear-gradient";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type AccessibilityState, type StyleProp, type ViewStyle } from "react-native";
import { markerColor } from "@/map/markerStyle";
import { useThemedStyles, useTheme } from "./ThemeProvider";
import { useFocusVisible } from "./useFocusVisible";
import { focusRing, typography, type Palette } from "./theme";

export function GradientButton({
  label,
  onPress,
  disabled = false,
  busy = false,
  accessibilityLabel,
  accessibilityState,
  variant = "primary",
  tall = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
  accessibilityState?: AccessibilityState;
  variant?: "primary" | "tonal" | "ghost" | "destructive";
  tall?: boolean;
}) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const focus = useFocusVisible();
  const primaryFill = pressed ? theme.primaryPressed : hovered ? theme.primaryHover : theme.primary;
  const fills = { primary: primaryFill, tonal: theme.primarySubtle, ghost: "transparent", destructive: theme.dangerSubtle };
  const labels = { primary: theme.onPrimary, tonal: theme.primaryText, ghost: theme.primaryText, destructive: theme.danger };
  const fill = disabled || busy ? theme.disabledFill : fills[variant];
  const color = disabled || busy ? theme.disabledText : labels[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      disabled={disabled || busy}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      onFocus={focus.onFocus}
      onBlur={focus.onBlur}
      style={[styles.gradientPress, focus.focusVisible && focusRing(theme.focus)]}
    >
      <LinearGradient colors={[fill, fill]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.gradientFill, tall && styles.tall, variant === "tonal" && styles.tonal]}>
        {busy ? <ActivityIndicator color={color} /> : <Text style={[typography.control, { color }]}>{label}</Text>}
      </LinearGradient>
    </Pressable>
  );
}

export function GradientHeader({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <LinearGradient colors={theme.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.header, style]}>
      {children}
    </LinearGradient>
  );
}

export function Chip({
  label,
  selected = false,
  onPress,
  count,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  count?: number;
}) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const focus = useFocusVisible();
  const text = typeof count === "number" ? `${label}, ${count}` : label;
  const style = [styles.chip, typeof count === "number" && styles.countedChip, selected && styles.chipSelected, focus.focusVisible && focusRing(theme.focus)];
  const labelStyle = [styles.chipText, typeof count === "number" && styles.countedChipText, selected && styles.chipTextSelected];
  const content = <>
    <Text style={labelStyle}>{label}</Text>
    {typeof count === "number" && <Text style={styles.chipCount}>{count}</Text>}
  </>;
  if (!onPress) return <View style={style}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      aria-checked={selected}
      accessibilityLabel={text}
      onPress={onPress}
      onFocus={focus.onFocus}
      onBlur={focus.onBlur}
      style={style}
    >
      {content}
    </Pressable>
  );
}

export function CoverPlaceholder({ tag, style }: { tag?: string | null; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const color = markerColor(tag);
  return <LinearGradient colors={[color, theme.primary]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.cover, style]} />;
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    gradientPress: { borderRadius: 12, overflow: "hidden" },
    tall: { minHeight: 52, paddingHorizontal: 10 },
    tonal: { borderWidth: 1, borderColor: theme.line, borderRadius: 12 },
    gradientFill: { minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, paddingVertical: 10 },
    header: { paddingHorizontal: 16, paddingVertical: 14 },
    chip: { borderRadius: 16, backgroundColor: theme.chip, paddingHorizontal: 12, paddingVertical: 7 },
    chipSelected: { backgroundColor: theme.primary },
    chipText: { color: theme.chipText, fontSize: 14, lineHeight: 20, fontWeight: "600" },
    countedChip: { flexDirection: "row", alignItems: "center", gap: 6 },
    countedChipText: { fontSize: 15, flexShrink: 1 },
    chipCount: { color: theme.muted, backgroundColor: theme.surfaceMuted, overflow: "hidden", borderRadius: 12, paddingHorizontal: 6, fontSize: 14, lineHeight: 18 },
    chipTextSelected: { color: theme.onPrimary },
    cover: { width: "100%", height: "100%" },
  });
}
