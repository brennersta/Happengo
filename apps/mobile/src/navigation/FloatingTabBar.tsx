import { useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { safeEdge } from "@/map/discoverChrome";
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
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const compact = width < 400;
  const tight = width < 350;
  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom: safeEdge(14, insets.bottom, "bottom"), paddingLeft: safeEdge(8, insets.left, "left"), paddingRight: safeEdge(8, insets.right, "right") }]}>
      <View style={[styles.pill, compact && styles.pillFill, tight && styles.pillTight]}>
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
              compact={compact}
              tight={tight}
            />
          );
        })}
      </View>
    </View>
  );
}

function TabItem({ label, icon, selected, onPress, compact, tight }: { label: string; icon: keyof typeof Ionicons.glyphMap; selected: boolean; onPress: () => void; compact: boolean; tight: boolean }) {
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
      style={[styles.item, compact && styles.itemCompact, tight && styles.itemTight, focused && focusRing(theme.focus)]}
    >
      <Ionicons name={icon} size={18} color={color} />
      <Text numberOfLines={1} style={[styles.label, compact && styles.labelCompact, tight && styles.labelTight, selected && styles.labelActive]}>{label}</Text>
    </Pressable>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    host: { position: "absolute", left: 0, right: 0, alignItems: "center" },
    pill: {
      flexDirection: "row",
      alignItems: "center",
      maxWidth: "100%",
      backgroundColor: theme.surface,
      borderRadius: 28,
      paddingHorizontal: 8,
      paddingVertical: 6,
      gap: 2,
      ...theme.shadow,
    },
    pillFill: { width: "100%" },
    pillTight: { paddingHorizontal: 4, gap: 0 },
    item: { minWidth: 72, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, paddingVertical: 6, gap: 2 },
    itemCompact: { flex: 1, minWidth: 0, paddingHorizontal: 4 },
    itemTight: { paddingHorizontal: 1 },
    label: { color: theme.muted, fontSize: 12, fontWeight: "600" },
    labelCompact: { fontSize: 10 },
    labelTight: { fontSize: 9 },
    labelActive: { color: theme.primaryText },
  });
}
