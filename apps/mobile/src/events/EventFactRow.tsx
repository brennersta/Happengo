import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";

export function EventFactRow({ icon, label, value, children }: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  children?: ReactNode;
}) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const named = children == null;
  return (
    <View
      style={styles.fact}
      accessible={named}
      accessibilityRole={named ? "text" : undefined}
      accessibilityLabel={named ? `${label}: ${value}` : undefined}
    >
      <Ionicons name={icon} size={18} color={theme.primaryText} />
      <View style={styles.factBody}>
        <Text style={styles.factValue}>{value}</Text>
        {children}
      </View>
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    fact: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
    factBody: { flex: 1, gap: 2 },
    factValue: { color: theme.ink, fontSize: 15, lineHeight: 21 },
  });
}
