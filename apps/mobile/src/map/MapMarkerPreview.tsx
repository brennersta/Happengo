import { useRouter } from "expo-router";
import { VerificationBadge } from "@/profiles/ProfileIdentity";
import { Animated, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import type { DiscoverItem } from "@/incidents/discoverItems";
import { attendanceCountsMessage } from "@/events/attendanceCopy";
import { displayAddress } from "@/events/displayAddress";
import { formatEventTime, type MapEvent } from "@/events/mapEvents";
import { isHappeningNow } from "@/events/liveState";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { EventCoverImage } from "@/events/EventCoverImage";
import { EventFactRow } from "@/events/EventFactRow";
import { EventWaves } from "@/events/EventWaves";
import { CoverPlaceholder, GradientButton } from "@/theme/ui";
import { previewPlacement } from "./previewPlacement";
import type { MapPoint } from "./types";
import { useAnchorRef, useTourAnchor } from "@/tour/tourAnchors";

export function MapMarkerPreview({ item, placeEvents, onSelectEvent, now, position, mapSize, topInset, bottomInset, onClose, onOpen, onExpired, animateEntry = false, exampleLabel }: {
  item: DiscoverItem;
  placeEvents?: readonly MapEvent[];
  onSelectEvent?: (id: string) => void;
  now: number;
  position: MapPoint;
  mapSize: { width: number; height: number };
  topInset: number;
  bottomInset: number;
  onClose: () => void;
  onOpen: () => void;
  onExpired?: () => void;
  animateEntry?: boolean;
  exampleLabel?: string;
}) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const styles = useThemedStyles(createStyles);
  const [entry] = useState(() => new Animated.Value(animateEntry ? 28 : 0));
  useEffect(() => {
    if (!animateEntry) { entry.setValue(0); return; }
    const animation = Animated.timing(entry, { toValue: 0, duration: 260, useNativeDriver: Platform.OS !== "web" });
    animation.start();
    return () => animation.stop();
  }, [animateEntry, entry]);
  const [cardHeight, setCardHeight] = useState(0);
  const cardRef = useAnchorRef();
  useTourAnchor("preview", cardRef);
  const router = useRouter();
  const isEvent = item.kind === "event";
  const title = isEvent ? item.value.title : t(`incidents.categories.${item.value.category}`);
  const live = isEvent && isHappeningNow(item.value.startAt, item.value.endAt, new Date(now));
  const address = displayAddress(item.value.address);
  const { arrowLeft, arrowTop, ...placement } = previewPlacement(position, mapSize, cardHeight, topInset, bottomInset);

  return (
    <View pointerEvents="box-none" style={styles.layer}>
      <View pointerEvents="none" style={[styles.arrow, !isEvent && styles.incidentArrow, { left: arrowLeft, top: arrowTop }]} />
      <View ref={cardRef} collapsable={false} testID="tour-preview" pointerEvents="auto"
        {...(Platform.OS === "web" ? { dataSet: { discoverChrome: "true" } } : {})} onLayout={(event) => {
        const nextHeight = event.nativeEvent.layout.height;
        setCardHeight((current) => current === nextHeight ? current : nextHeight);
      }} style={[styles.card, !isEvent && styles.incidentCard, placement]}>
        <Animated.View style={{ flexShrink: 1, transform: [{ translateY: entry }] }}>
        <ScrollView ref={scrollRef} style={styles.scroll} contentContainerStyle={styles.content}>
          {isEvent ? <View testID="event-preview-cover" style={styles.cover}><EventCoverImage uri={item.value.coverPhotoUrl} onExpired={onExpired} placeholder={
            <View style={StyleSheet.absoluteFill}>
              <CoverPlaceholder tag={item.value.tags[0]} />
              <EventWaves testID="event-preview-waves" />
            </View>
          } />
            {exampleLabel ? <Text style={styles.exampleBadge}>{exampleLabel}</Text> : null}
            {item.value.photoCount > 1 ? <Text style={styles.morePhotos}>+{item.value.photoCount - 1}</Text> : null}
          </View> : null}
          <View style={styles.header}>
            <Text numberOfLines={exampleLabel ? 2 : 1} style={[styles.title, !isEvent && styles.incidentTitle]}>{title}</Text>
            {live ? <Text style={styles.live}>{t("discover.now")}</Text> : null}
            <Pressable accessibilityRole="button" accessibilityLabel={t("discover.closePreview")} onPress={onClose} style={styles.close}>
              <Ionicons name="close" size={18} color={theme.ink} />
            </Pressable>
          </View>
          {isEvent ? (
            <>
              <View testID="event-preview-tags" style={styles.tags}>
                {item.value.tags.slice(0, 3).map((tag) => <Text key={tag} style={styles.tag}>{t(`tags.${tag}`)}</Text>)}
              </View>
              {item.value.hostVerification && item.value.hostUserId ? <Pressable accessibilityRole="link"
                style={{ minHeight: 44, justifyContent: "center" }}
                onPress={() => router.push({ pathname: "/users/[id]" as never, params: { id: item.value.hostUserId!, fromEvent: item.value.id } })}>
                <Text numberOfLines={1} style={styles.meta}>{item.value.hostDisplayName}</Text>
                <VerificationBadge verification={item.value.hostVerification} />
              </Pressable> : null}
              {item.value.description ? <Text numberOfLines={2} style={styles.description}>{item.value.description}</Text> : null}
              <EventFactRow icon="calendar-outline" label={t("eventDetail.when")} value={formatEventTime(item.value, t("localeCode"))} />
              {address ? <EventFactRow icon="location-outline" label={t("eventDetail.where")} value={address} /> : null}
              <EventFactRow icon="people-outline" label={t("eventDetail.attendees")} value={attendanceCountsMessage(t, item.value)} />
              {placeEvents && placeEvents.length > 1 && onSelectEvent ? (
                <View style={styles.placeList} testID="same-place-events">
                  <Text accessibilityRole="header" style={styles.placeHeading}>{t("discover.samePlaceTitle")}</Text>
                  {placeEvents.filter((event) => event.id !== item.value.id).map((event) => {
                    const time = formatEventTime(event, t("localeCode"));
                    const tag = event.tags[0] ? t(`tags.${event.tags[0]}`) : "";
                    const detail = tag ? `${time} · ${tag}` : time;
                    return <Pressable key={event.id} accessibilityRole="button"
                      accessibilityLabel={t("discover.samePlaceRow", { title: event.title, detail })}
                      style={styles.placeRow} onPress={() => {
                        onSelectEvent(event.id);
                        scrollRef.current?.scrollTo({ y: 0, animated: false });
                      }}>
                      <Text numberOfLines={1} style={styles.placeHeading}>{event.title}</Text>
                      <Text style={styles.meta}>{detail}</Text>
                    </Pressable>;
                  })}
                </View>
              ) : null}
            </>
          ) : (
            <>
              <Text numberOfLines={3} style={styles.description}>{item.value.description}</Text>
              {address ? <Text numberOfLines={1} style={styles.meta}>{address}</Text> : null}
              <Text style={styles.meta}>{t("incidents.reportedAgo", { time: relativeTime(item.value.createdAt, i18n.language) })}</Text>
            </>
          )}
          <GradientButton label={t(isEvent ? "discover.viewEvent" : "incidents.viewIncident")} onPress={onOpen} />
        </ScrollView>
        </Animated.View>
      </View>
    </View>
  );
}

function relativeTime(value: string, locale: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60_000));
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (minutes < 60) return formatter.format(-minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return formatter.format(-hours, "hour");
  return formatter.format(-Math.floor(hours / 24), "day");
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    layer: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 3 },
    card: { position: "absolute", overflow: "hidden", backgroundColor: theme.surfaceRaised, borderRadius: 16, borderWidth: 1, borderColor: theme.line, ...theme.shadow },
    scroll: { flexGrow: 0, flexShrink: 1 },
    content: { padding: 14, gap: 8 },
    arrow: { position: "absolute", width: 14, height: 14, backgroundColor: theme.surfaceRaised, borderRightWidth: 1, borderBottomWidth: 1, borderColor: theme.line, transform: [{ rotate: "45deg" }] },
    incidentCard: { backgroundColor: theme.incidentSubtle, borderColor: theme.incidentLine },
    incidentArrow: { backgroundColor: theme.incidentSubtle, borderColor: theme.incidentLine },
    morePhotos: { position: "absolute", bottom: 8, right: 8, backgroundColor: theme.surface, color: theme.ink, fontSize: 14, paddingHorizontal: 6, borderRadius: 7 },
    exampleBadge: { position: "absolute", top: 8, right: 8, color: theme.ink, backgroundColor: theme.surface, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, fontSize: 14, lineHeight: 20 },
    cover: { height: 128, marginTop: -14, marginHorizontal: -14, borderTopLeftRadius: 15, borderTopRightRadius: 15, overflow: "hidden" },
    header: { flexDirection: "row", alignItems: "center", gap: 8 },
    title: { flex: 1, color: theme.ink, fontSize: 17, fontWeight: "800" },
    incidentTitle: { color: theme.incidentText },
    live: { color: theme.live, backgroundColor: theme.liveBg, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, fontSize: 14, lineHeight: 20, fontWeight: "700", overflow: "hidden" },
    close: { width: 30, height: 30, alignItems: "center", justifyContent: "center", borderRadius: 15, backgroundColor: theme.page },
    meta: { color: theme.muted, fontSize: 14, lineHeight: 20 },
    description: { color: theme.ink, fontSize: 14, lineHeight: 20 },
    placeList: { gap: 5, marginTop: 4 },
    placeHeading: { color: theme.ink, fontSize: 14, fontWeight: "700" },
    placeRow: { minHeight: 44, justifyContent: "center", backgroundColor: theme.surfaceMuted, borderRadius: 8, paddingVertical: 5, paddingHorizontal: 8 },
    tags: { flexDirection: "row", flexWrap: "wrap", gap: 5 },
    tag: { color: theme.muted, backgroundColor: theme.surfaceMuted, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, fontSize: 14, lineHeight: 20, overflow: "hidden" },
  });
}
