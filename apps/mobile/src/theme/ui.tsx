import { useState, type ReactNode } from "react";
import { LinearGradient } from "expo-linear-gradient";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type AccessibilityState, type StyleProp, type ViewStyle } from "react-native";
import { markerColor } from "@/map/markerStyle";
import { useThemedStyles, useTheme } from "./ThemeProvider";
import { useFocusVisible } from "./useFocusVisible";
import { focusRing, type Palette } from "./theme";

export function GradientButton({
  label,
  onPress,
  disabled = false,
  busy = false,
  accessibilityLabel,
  accessibilityState,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
  accessibilityState?: AccessibilityState;
}) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const focus = useFocusVisible();
  const fill = pressed ? theme.primaryPressed : hovered ? theme.primaryHover : theme.primary;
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
      style={[styles.gradientPress, focus.focusVisible && focusRing(theme.focus), (disabled || busy) && styles.disabled]}
    >
      <LinearGradient colors={[fill, fill]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.gradientFill}>
        {busy ? <ActivityIndicator color={theme.onPrimary} /> : <Text style={styles.gradientText}>{label}</Text>}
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
  const text = typeof count === "number" ? `${label} ${count}` : label;
  const style = [styles.chip, selected && styles.chipSelected, focus.focusVisible && focusRing(theme.focus)];
  const labelStyle = [styles.chipText, selected && styles.chipTextSelected];
  if (!onPress) return <View style={style}><Text style={labelStyle}>{text}</Text></View>;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={text}
      onPress={onPress}
      onFocus={focus.onFocus}
      onBlur={focus.onBlur}
      style={style}
    >
      <Text style={labelStyle}>{text}</Text>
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
    gradientFill: { minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, paddingVertical: 10 },
    gradientText: { color: theme.onPrimary, fontSize: 15, fontWeight: "700" },
    disabled: { opacity: 0.6 },
    header: { paddingHorizontal: 16, paddingVertical: 14 },
    chip: { borderRadius: 16, backgroundColor: theme.chip, paddingHorizontal: 12, paddingVertical: 7 },
    chipSelected: { backgroundColor: theme.primary },
    chipText: { color: theme.chipText, fontSize: 13, fontWeight: "600" },
    chipTextSelected: { color: theme.onPrimary },
    cover: { width: "100%", height: "100%" },
  });
}
