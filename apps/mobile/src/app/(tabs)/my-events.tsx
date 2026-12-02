import { EventViewCounts } from "@/events/EventViewCounts";
import { VerificationBadge } from "@/profiles/ProfileIdentity";
import { SuspendedBanner, useSuspension } from "@/auth/SuspendedBanner";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useFocusEffect, usePathname, useRouter } from "expo-router";
import { useScreenActive } from "@/navigation/useScreenActive";
import { useTranslation } from "react-i18next";
import { auth } from "@/auth";
import { fetchClient } from "@/api/client";
import { mocksEnabled } from "@/mocks/config";
import { displayAddress } from "@/events/displayAddress";
import { eventGridColumns } from "@/events/eventGrid";
import { hasEnded, isHappeningNow } from "@/events/liveState";
import { formatEventTime } from "@/events/mapEvents";
import { useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { MapPopup } from "@/navigation/MapPopup";
import { Chip, GradientButton } from "@/theme/ui";
import { EventCoverImage } from "@/events/EventCoverImage";

type EventScope = "hosting" | "participated";

export default function MyEventsScreen() {
  const { t } = useTranslation();
  const active = useScreenActive((path) => path === "/my-events");
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const returnTo = usePathname();
  const { width } = useWindowDimensions();
  const columns = eventGridColumns(width);
  const cardWidth = columns === 1 ? "100%" : columns === 2 ? "48.5%" : "32%";
  const [signedIn, setSignedIn] = useState(false);
  const [scope, setScope] = useState<EventScope>("hosting");
  const suspension = useSuspension();
  const isDemo = mocksEnabled();

  useFocusEffect(useCallback(() => {
    let active = true;
    void auth.getAccessToken().then((token) => { if (active) setSignedIn(Boolean(token)); })
      .catch(() => { if (active) setSignedIn(false); });
    return () => { active = false; };
  }, []));

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const eventsQuery = useQuery({
    queryKey: ["my-events", scope],
    enabled: signedIn || isDemo,
    queryFn: async () => {
      const { data, error, response } = await fetchClient.GET("/v1/events/mine", { params: { query: { scope } } });
      if (error || !data) throw new Error(response.statusText || t("myEvents.loadError"));
      return data.items;
    },
  });
  const groups = useMemo(() => {
    const items = eventsQuery.data ?? [];
    const upcoming = items.filter((event) => !hasEnded(event.endAt, new Date(now)))
      .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
    const past = items.filter((event) => hasEnded(event.endAt, new Date(now)))
      .sort((a, b) => Date.parse(b.endAt) - Date.parse(a.endAt));
    return { upcoming, past };
  }, [eventsQuery.data, now]);

  if (!active) return null;
  return (
    <MapPopup dialog="detail">
      <ScrollView contentContainerStyle={styles.content} style={styles.screen}>
        <Text style={styles.title}>{t("tabs.myEvents")}</Text>
        <SuspendedBanner suspension={suspension} />
        <View style={styles.tabs}>
          {(["hosting", "participated"] as const).map((value) => <Pressable key={value} accessibilityRole="tab"
            accessibilityState={{ selected: scope === value }} aria-selected={scope === value} onPress={() => setScope(value)} style={[styles.tab, scope === value && styles.tabOn]}>
            <Text numberOfLines={1} style={[styles.tabText, scope === value && styles.tabTextOn]}>{t(`myEvents.scope.${value}`)}</Text>
          </Pressable>)}
        </View>
        {!signedIn && !isDemo ? (
          <View style={styles.message}>
            <Text style={styles.body}>{t("myEvents.signIn")}</Text>
            <GradientButton label={t("auth.goToSignIn")} onPress={() => router.push({ pathname: "/(tabs)/profile", params: { returnTo } })} />
          </View>
        ) : eventsQuery.isLoading ? (
          <View style={styles.message}><ActivityIndicator /><Text style={styles.body}>{t("discover.loading")}</Text></View>
        ) : eventsQuery.isError ? (
          <View style={styles.message}>
            <Text style={styles.body}>{t("myEvents.loadError")}</Text>
            <GradientButton label={t("discover.retry")} onPress={() => void eventsQuery.refetch()} />
          </View>
        ) : (["upcoming", "past"] as const).map((period) => <View key={period} style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>{t(`myEvents.${period}Count`, { count: groups[period].length })}</Text>
          {groups[period].length === 0 ? <Text style={styles.body}>{t(`myEvents.scopeEmpty.${scope}.${period}`)}</Text> : <View style={styles.grid}>
            {groups[period].map((item) => {
              const live = !item.cancelledAt && isHappeningNow(item.startAt, item.endAt, new Date(now));
              const ended = hasEnded(item.endAt, new Date(now));
              const cancelled = Boolean(item.cancelledAt);
              const address = displayAddress(item.address);
              return (
                <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={t("discover.openDetails", { title: item.title })}
                  onPress={() => router.push({ pathname: "/events/[id]", params: { id: item.id } })}
                  style={[styles.card, { width: cardWidth }, ended && styles.past, cancelled && styles.cancelled]}>
                  <View style={styles.cover}><EventCoverImage uri={item.coverPhotoUrl} tag={item.tags[0]} onExpired={() => void eventsQuery.refetch()} /></View>
                  <View style={styles.cardBody}>
                    <View style={styles.heading}>
                      <Text style={[styles.eventTitle, ended && styles.pastTitle]}>{item.title}</Text>
                      {item.myAttendanceStatus === "requested" ? <Text style={styles.ended}>{t("myEvents.requested")}</Text> : null}
                      {live ? <Text style={styles.badge}>{t("myEvents.ongoing")}</Text> : null}
                      {cancelled ? <Text style={styles.cancelledBadge}>{t("myEvents.cancelled")}</Text> : null}
                      {ended ? <Text style={styles.ended}>{t("myEvents.ended")}</Text> : null}
                    </View>
                    {item.moderationState === "under_review" || item.moderationState === "hidden" ? (
                      <Text style={styles.cancelledBadge}>{t(`eventDetail.moderation.${item.moderationState}`)}</Text>
                    ) : null}
                    <VerificationBadge verification={item.hostVerification} iconOnly />
                    {item.isOwner && <EventViewCounts event={item} />}
                    {item.description ? <Text numberOfLines={2} style={styles.description}>{item.description}</Text> : null}
                    <Text style={styles.meta}>{address ?? t("discover.addressUnavailable")}</Text>
                    <Text style={styles.meta}>{formatEventTime(item, t("localeCode"))}</Text>
                    <Text style={styles.meta}>{t("eventDetail.attendingCount", { count: item.attendingCount })}</Text>
                    <View style={styles.tags}>
                      {item.tags.map((tag) => <Chip key={tag} label={t(`tags.${tag}`)} />)}
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>}
        </View>)}
      </ScrollView>
    </MapPopup>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: "transparent" },
    content: { padding: 20, paddingBottom: 120, gap: 14, width: "100%", maxWidth: 1120, alignSelf: "center" },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
    title: { color: theme.primaryText, fontSize: 32, fontWeight: "800" },
    tabs: { flexDirection: "row", gap: 8 },
    section: { gap: 12 },
    sectionTitle: { color: theme.ink, fontSize: 18, fontWeight: "700" },
    tab: { minHeight: 44, flexShrink: 1, justifyContent: "center", borderRadius: 12, backgroundColor: theme.surface, paddingHorizontal: 14, paddingVertical: 8 },
    tabOn: { backgroundColor: theme.primary },
    tabText: { color: theme.muted, fontWeight: "700" },
    tabTextOn: { color: theme.onPrimary },
    card: { backgroundColor: theme.surface, borderRadius: 18, overflow: "hidden", ...theme.shadow },
    past: { opacity: 0.62 },
    pastTitle: { color: theme.muted },
    cover: { height: 140 },
    cardBody: { padding: 14, gap: 6 },
    heading: { flexDirection: "row", alignItems: "center", gap: 8 },
    eventTitle: { flex: 1, color: theme.ink, fontSize: 18, fontWeight: "800" },
    badge: { color: theme.onPrimary, backgroundColor: theme.primary, overflow: "hidden", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, fontSize: 14, lineHeight: 20, fontWeight: "700" },
    ended: { color: theme.muted, backgroundColor: theme.chip, overflow: "hidden", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, fontSize: 14, lineHeight: 20, fontWeight: "700" },
    cancelled: { borderWidth: 1, borderColor: theme.danger },
    cancelledBadge: { color: theme.danger, backgroundColor: theme.dangerSubtle, overflow: "hidden", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, fontSize: 14, lineHeight: 20, fontWeight: "800" },
    description: { color: theme.ink, fontSize: 14, lineHeight: 20 },
    meta: { color: theme.muted, fontSize: 14, lineHeight: 20 },
    tags: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
    message: { paddingVertical: 24, gap: 12, alignItems: "center" },
    body: { color: theme.muted, textAlign: "center" },
  });
}
