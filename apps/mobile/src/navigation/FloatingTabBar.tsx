import { useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import { focusRing, type Palette } from "@/theme/theme";

const icons: Record<string, keyof typeof Ionicons.glyphMap> = {
  index: "map-outline",
  "my-events": "calendar-outline",
  friends: "people-outline",
  profile: "person-outline",
};

type TabBarModel = {
  state: { index: number; routes: { key: string; name: string }[] };
  descriptors: Record<string, { options: { title?: string } }>;
  navigateToTab: (routeKey: string) => void;
};

export function FloatingTabBar({ state, descriptors, navigateToTab }: TabBarModel) {
  const styles = useThemedStyles(createStyles);
  return (
    <View pointerEvents="box-none" style={styles.host}>
      <View style={styles.pill}>
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const label = descriptors[route.key]?.options.title ?? route.name;
          return (
            <TabItem
              key={route.key}
              label={label}
              icon={icons[route.name] ?? "ellipse-outline"}
              selected={focused}
              onPress={() => { if (!focused) navigateToTab(route.key); }}
            />
          );
        })}
      </View>
    </View>
  );
}

function TabItem({ label, icon, selected, onPress }: { label: string; icon: keyof typeof Ionicons.glyphMap; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [focused, setFocused] = useState(false);
  const color = selected ? theme.primaryText : theme.muted;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={[styles.item, focused && focusRing(theme.focus)]}
    >
      <Ionicons name={icon} size={18} color={color} />
      <Text style={[styles.label, selected && styles.labelActive]}>{label}</Text>
    </Pressable>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    host: { position: "absolute", left: 0, right: 0, bottom: 14, alignItems: "center" },
    pill: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: theme.surface,
      borderRadius: 28,
      paddingHorizontal: 8,
      paddingVertical: 6,
      gap: 2,
      ...theme.shadow,
    },
    item: { minWidth: 76, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, paddingVertical: 6, gap: 2 },
    label: { color: theme.muted, fontSize: 12, fontWeight: "600" },
    labelActive: { color: theme.primaryText },
  });
}
