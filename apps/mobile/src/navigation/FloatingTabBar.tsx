import { useQuery } from "@tanstack/react-query";
import { moderationSummaryQuery } from "@/reports/moderationSummaryQuery";
import { myProfileQuery } from "@/auth/myProfileQuery";
import { useSignedIn } from "@/auth/useSignedIn";
import { useSyncExternalStore } from "react";
import { discoverMapStore } from "@/map/discoverMapStore";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePathname, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { safeEdge, tabBarOffset, tabIconSize, tabItemGap, tabLabelHeight, tabPillHeight, tabPillPadding } from "@/map/discoverChrome";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import { useFocusVisible } from "@/theme/useFocusVisible";
import { focusRing, type Palette } from "@/theme/theme";
import { useAnchorRef, useTourAnchor } from "@/tour/tourAnchors";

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
  profilePriority?: boolean;
};

const appTabs = [
  { name: "index", href: "/" },
  { name: "my-events", href: "/my-events" },
  { name: "friends", href: "/friends" },
  { name: "profile", href: "/profile" },
] as const;

/** Stays above popups, including screens outside the tab navigator. */
export function AppTabBar() {
  const { t } = useTranslation();
  const path = usePathname();
  const router = useRouter();
  const normalized = path === "/index" ? "/" : path.replace(/\/$/, "") || "/";
  const labels: Record<(typeof appTabs)[number]["name"], string> = {
    index: t("tabs.discover"),
    "my-events": t("tabs.myEvents"),
    friends: t("tabs.friends"),
    profile: t("tabs.profile"),
  };
  const overlay = useSyncExternalStore(discoverMapStore.subscribe, () => discoverMapStore.getSnapshot().overlayOpen, () => false);
  const index = appTabs.findIndex((tab) => tab.href === "/" ? normalized === "/" : normalized === tab.href);
  const signedIn = useSignedIn().data === true;
  const profile = useQuery({ ...myProfileQuery, enabled: signedIn && index >= 0 });
  const isModerator = signedIn && profile.data?.isModerator === true;
  const summary = useQuery({ ...moderationSummaryQuery, enabled: isModerator && index >= 0 });
  if (index < 0 || (normalized === "/" && overlay)) return null;
  return (
    <FloatingTabBar
      profilePriority={isModerator && (summary.data?.priorityItems ?? 0) > 0}
      descriptors={Object.fromEntries(appTabs.map((tab) => [tab.name, { options: { title: labels[tab.name] } }]))}
      navigateToTab={(routeKey) => {
        const tab = appTabs.find((item) => item.name === routeKey);
        if (tab) router.navigate(tab.href as never);
      }}
      state={{ index, routes: appTabs.map((tab) => ({ key: tab.name, name: tab.name })) }}
    />
  );
}

export function FloatingTabBar({ state, descriptors, navigateToTab, profilePriority }: TabBarModel) {
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const compact = width < 400;
  const tight = width < 350;
  const pillRef = useAnchorRef();
  useTourAnchor("tabs", pillRef);
  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom: safeEdge(tabBarOffset, insets.bottom, "bottom"), paddingLeft: safeEdge(compact ? 8 : 20, insets.left, "left"), paddingRight: safeEdge(compact ? 8 : 20, insets.right, "right") }]} {...(Platform.OS === "web" ? { dataSet: { tabBar: "true" } } : {})}>
      <View ref={pillRef} collapsable={false} testID="tour-tabs" style={[styles.pill, compact && styles.pillFill, tight && styles.pillTight]}>
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const label = descriptors[route.key]?.options.title ?? route.name;
          return (
            <TabItem
              key={route.key}
              label={label}
              dot={route.name === "profile" && profilePriority}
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

function TabItem({ label, icon, selected, onPress, compact, tight, dot }: { dot?: boolean; label: string; icon: keyof typeof Ionicons.glyphMap; selected: boolean; onPress: () => void; compact: boolean; tight: boolean }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const focus = useFocusVisible();
  const color = selected ? theme.primaryText : theme.muted;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      onFocus={focus.onFocus}
      onBlur={focus.onBlur}
      style={[styles.item, compact && styles.itemCompact, tight && styles.itemTight, focus.focusVisible && focusRing(theme.focus)]}
    >
      <View>
        <Ionicons name={icon} size={tabIconSize} color={color} />
        {dot ? <View testID="profile-moderation-dot" style={styles.dot} /> : null}
      </View>
      <Text numberOfLines={1} style={[styles.label, selected && styles.labelActive]}>{label}</Text>
    </Pressable>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    host: { position: "absolute", left: 0, right: 0, alignItems: "center" },
    pill: {
      flexDirection: "row",
      alignItems: "stretch",
      maxWidth: "100%",
      backgroundColor: theme.surface,
      borderRadius: 28,
      paddingHorizontal: 8,
      height: tabPillHeight,
      paddingVertical: tabPillPadding,
      gap: 2,
      ...theme.shadow,
    },
    pillFill: { width: "100%" },
    pillTight: { paddingHorizontal: 4, gap: 0 },
    item: { minWidth: 72, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, paddingVertical: tabPillPadding, gap: tabItemGap },
    itemCompact: { flexGrow: 1, flexShrink: 1, minWidth: 0, paddingHorizontal: 3 },
    itemTight: { paddingHorizontal: 1 },
    dot: { position: "absolute", right: -3, top: -2, width: 7, height: 7, borderRadius: 4, backgroundColor: theme.primary },
    label: { color: theme.muted, fontSize: 12, lineHeight: tabLabelHeight, fontWeight: "600", textAlign: "center" },
    labelActive: { color: theme.primaryText },
  });
}
