import { useRouter } from "expo-router";
import { VerificationBadge } from "@/profiles/ProfileIdentity";
import { Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useEffect, useRef, useState, type ComponentRef, type ComponentProps } from "react";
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
import { livePreviewPlacement, previewPinHeight } from "./previewPlacement";
import { SamePlaceDots } from "./SamePlaceDots";
import { useSamePlaceWheel } from "./useSamePlaceWheel";
import { useReduceMotion } from "@/theme/useReduceMotion";
import type { MapPoint } from "./types";
import { useAnchorRef, useTourAnchor } from "@/tour/tourAnchors";

export function MapMarkerPreview({ item, placeEvents, onSelectEvent, onPan, now, position, mapSize, topInset, bottomInset, onClose, onOpen, onExpired, animateEntry = false, exampleLabel }: {
  item: DiscoverItem;
  placeEvents?: readonly MapEvent[];
  onSelectEvent?: (id: string) => void;
  onPan: (y: number) => void;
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
  const [contentHeight, setContentHeight] = useState(0);
  const [footerHeight, setFooterHeight] = useState(0);
  const reduceMotion = useReduceMotion();
  const lastPan = useRef("");
  const pageAnimation = useRef<Animated.CompositeAnimation | null>(null);
  useEffect(() => () => pageAnimation.current?.stop(), []);
  const [slide] = useState(() => new Animated.Value(0));
  const cardRef = useAnchorRef();
  useTourAnchor("preview", cardRef);
  const router = useRouter();
  const isEvent = item.kind === "event";
  const title = isEvent ? item.value.title : t(`incidents.categories.${item.value.category}`);
  const live = isEvent && isHappeningNow(item.value.startAt, item.value.endAt, new Date(now));
  const address = displayAddress(item.value.address);
  const pages = isEvent && placeEvents && placeEvents.length > 1 ? placeEvents : null;
  const page = pages && isEvent ? pages.findIndex((event) => event.id === item.value.id) : -1;
  const usableHeight = Math.max(1, mapSize.height - topInset - bottomInset);
  const groupedHeightLimit = Math.min(484, Math.max(1, usableHeight - previewPinHeight - 10));
  const measuredGroupedHeight = contentHeight && footerHeight ? contentHeight + footerHeight : 0;
  const height = pages ? Math.min(groupedHeightLimit, measuredGroupedHeight) : contentHeight;
  const { arrowLeft, arrowTop, arrowAboveCard, showArrow, panY, ...placement } =
    livePreviewPlacement(position, mapSize, height, topInset, bottomInset);
  const layoutKey = `${height}:${mapSize.width}:${mapSize.height}:${topInset}:${bottomInset}`;
  useEffect(() => {
    if (Math.abs(panY) < 1 || lastPan.current === layoutKey) return;
    lastPan.current = layoutKey;
    onPan(panY);
  }, [layoutKey, onPan, panY]);
  const changingPage = useRef(false);
  const travel = Math.max(1, Math.min(160, height / 3));

  function animateSlide(toValue: number, duration: number, easing: (value: number) => number, onEnd?: () => void) {
    pageAnimation.current?.stop();
    pageAnimation.current = Animated.timing(slide, { toValue, duration, easing, useNativeDriver: Platform.OS !== "web" });
    pageAnimation.current.start(({ finished }) => { if (finished) onEnd?.(); });
  }

  function selectPage(index: number) {
    const target = pages?.[index];
    if (!target || index === page || !onSelectEvent || (changingPage.current && !reduceMotion)) return false;
    const show = () => {
      onSelectEvent(target.id);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    };
    if (reduceMotion) {
      pageAnimation.current?.stop();
      changingPage.current = false;
      slide.setValue(0);
      show();
      return true;
    }
    const direction = index > page ? 1 : -1;
    changingPage.current = true;
    animateSlide(-direction * travel, 115, Easing.in(Easing.quad), () => {
      slide.setValue(direction * travel);
      show();
      animateSlide(0, 225, Easing.out(Easing.cubic), () => { changingPage.current = false; });
    });
    return true;
  }

  useSamePlaceWheel(cardRef, pages !== null, (direction) => selectPage(page + direction));

  const touchStart = useRef<MapPoint | null>(null);
  function trackTouch({ nativeEvent }: Parameters<NonNullable<ComponentProps<typeof View>["onTouchStart"]>>[0]) {
    const touch = nativeEvent.touches.length === 1 ? nativeEvent.touches[0] : undefined;
    touchStart.current = touch ? { x: touch.pageX, y: touch.pageY } : null;
  }

  function touchMovement({ nativeEvent }: Parameters<NonNullable<ComponentProps<typeof View>["onTouchEnd"]>>[0]) {
    const start = touchStart.current;
    touchStart.current = null;
    const touch = nativeEvent.changedTouches[0];
    return start && touch ? { x: touch.pageX - start.x, y: touch.pageY - start.y } : null;
  }

  const swipe: Pick<ComponentProps<typeof View>, "onTouchStart" | "onTouchMove" | "onTouchEnd" | "onTouchCancel"> = {
    onTouchStart: trackTouch,
    onTouchMove: ({ nativeEvent }) => {
      const start = touchStart.current;
      const touch = nativeEvent.touches.length === 1 ? nativeEvent.touches[0] : undefined;
      if (reduceMotion || changingPage.current || !start || !touch) return;
      const x = touch.pageX - start.x;
      if (Math.abs(x) > Math.abs(touch.pageY - start.y) && pages?.[page - Math.sign(x)])
        slide.setValue(Math.max(-travel, Math.min(travel, x * 0.6)));
    },
    onTouchEnd: (event) => {
      const movement = touchMovement(event);
      if (movement && Math.abs(movement.x) >= 38 && Math.abs(movement.x) > Math.abs(movement.y) && selectPage(page - Math.sign(movement.x))) return;
      if (!reduceMotion && !changingPage.current) animateSlide(0, 130, Easing.out(Easing.quad));
    },
    onTouchCancel: () => {
      touchStart.current = null;
      if (!reduceMotion && !changingPage.current) animateSlide(0, 130, Easing.out(Easing.quad));
    },
  };
  const swipeTarget = Platform.OS === "web" ? { ...swipe, dataSet: { previewSwipe: "true" } } : swipe;
  const keyboard: Pick<ComponentProps<typeof View>, "tabIndex" | "onKeyDown"> = pages && Platform.OS === "web" ? {
    tabIndex: 0 as const,
    onKeyDown: (event) => {
      const { key } = event.nativeEvent;
      if (key !== "ArrowRight" && key !== "ArrowLeft") return;
      event.preventDefault();
      event.stopPropagation();
      selectPage(page + (key === "ArrowRight" ? 1 : -1));
    },
  } : {};

  return (
    <View pointerEvents="box-none" style={styles.layer}>
      {showArrow ? <View pointerEvents="none" testID="map-preview-pointer" style={[
        styles.arrow, !isEvent && styles.incidentArrow, arrowAboveCard && styles.arrowAbove,
        { left: arrowLeft, top: arrowTop },
      ]} /> : null}
      <View ref={cardRef} collapsable={false} testID="tour-preview" pointerEvents="auto"
        {...(Platform.OS === "web" ? { dataSet: { discoverChrome: "true" } } : {})} {...keyboard}
        style={[styles.card, !isEvent && styles.incidentCard, placement, pages && { height: height || groupedHeightLimit }]}>
        <Animated.View {...(pages ? swipeTarget : {})}
          style={[pages ? styles.pageContent : styles.singleContent,
            { transform: pages ? [{ translateX: slide }] : [{ translateY: entry }],
              ...(pages ? { opacity: slide.interpolate({ inputRange: [-travel, 0, travel], outputRange: [0, 1, 0], extrapolate: "clamp" }) } : {}),
            }]}>
        <ScrollView ref={scrollRef} style={[styles.scroll, pages && styles.pageScroll]}
          onContentSizeChange={(_, measuredHeight) => setContentHeight(Math.ceil(measuredHeight) + 2)}
          contentContainerStyle={styles.content}>
          {isEvent ? <View testID="event-preview-cover"
            style={styles.cover}><EventCoverImage uri={item.value.coverPhotoUrl} onExpired={onExpired} placeholder={
            <View style={StyleSheet.absoluteFill}>
              <CoverPlaceholder tag={item.value.tags[0]} />
              <EventWaves testID="event-preview-waves" />
            </View>
          } />
            {exampleLabel ? <Text style={styles.exampleBadge}>{exampleLabel}</Text> : null}
            {item.value.photoCount > 1 ? <Text style={styles.morePhotos}>+{item.value.photoCount - 1}</Text> : null}
          </View> : null}
          <View style={styles.header}>
            <Text testID="map-preview-title" numberOfLines={isEvent ? 2 : 1} style={[styles.title, !isEvent && styles.incidentTitle]}>{title}</Text>
            {live ? <Text style={styles.live}>{t("discover.now")}</Text> : null}
            <Pressable accessibilityRole="button" accessibilityLabel={t("discover.closePreview")} onPress={onClose} style={styles.close}>
              <Ionicons name="close" size={18} color={theme.ink} />
            </Pressable>
          </View>
          {isEvent ? (
            <>
              <View testID="event-preview-tags" style={styles.tags}>
                {item.value.tags.slice(0, 3).map((tag) => <View key={tag} style={styles.tag}>
                  <Text style={styles.tagText}>{t(`tags.${tag}`)}</Text>
                </View>)}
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
            </>
          ) : (
            <>
              <Text numberOfLines={3} style={styles.description}>{item.value.description}</Text>
              {address ? <Text numberOfLines={1} style={styles.meta}>{address}</Text> : null}
              <Text style={styles.meta}>{t("incidents.reportedAgo", { time: relativeTime(item.value.createdAt, i18n.language) })}</Text>
            </>
          )}
          {pages ? null : <GradientButton label={t(isEvent ? "discover.viewEvent" : "incidents.viewIncident")} onPress={onOpen} />}
        </ScrollView>
        </Animated.View>
        {pages ? <View style={styles.pageFooter} onLayout={({ nativeEvent }) => setFooterHeight(nativeEvent.layout.height)}>
          <GradientButton label={t("discover.viewEvent")} onPress={() => { if (!changingPage.current) onOpen(); }} />
        </View> : null}
        {pages ? <SamePlaceDots pages={pages} current={page} onSelect={selectPage} testID="same-place-dots" /> : null}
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
    singleContent: { flexShrink: 1 },
    pageContent: { flex: 1, minHeight: 0, overflow: "hidden" },
    pageScroll: { flexGrow: 1, ...(Platform.OS === "web" ? { touchAction: "pan-y" } : {}) },
    pageFooter: { flexShrink: 0, paddingHorizontal: 14, paddingBottom: 56, paddingTop: 6 },
    content: { padding: 14, gap: 8 },
    arrow: { position: "absolute", width: 14, height: 14, backgroundColor: theme.surfaceRaised, borderRightWidth: 1, borderBottomWidth: 1, borderColor: theme.line, transform: [{ rotate: "45deg" }] },
    arrowAbove: { transform: [{ rotate: "225deg" }] },
    incidentCard: { backgroundColor: theme.incidentSubtle, borderColor: theme.incidentLine },
    incidentArrow: { backgroundColor: theme.incidentSubtle, borderColor: theme.incidentLine },
    morePhotos: { position: "absolute", bottom: 8, right: 8, backgroundColor: theme.surface, color: theme.ink, fontSize: 14, paddingHorizontal: 6, borderRadius: 7 },
    exampleBadge: { position: "absolute", top: 8, right: 8, color: theme.ink, backgroundColor: theme.surface, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, fontSize: 14, lineHeight: 20 },
    cover: { height: 64, marginTop: -14, marginHorizontal: -14, borderTopLeftRadius: 15, borderTopRightRadius: 15, overflow: "hidden" },
    header: { flexDirection: "row", alignItems: "center", gap: 8 },
    title: { flex: 1, color: theme.ink, fontSize: 17, fontWeight: "800" },
    incidentTitle: { color: theme.incidentText },
    live: { color: theme.live, backgroundColor: theme.liveBg, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, fontSize: 14, lineHeight: 20, fontWeight: "700", overflow: "hidden" },
    close: { width: 30, height: 30, alignItems: "center", justifyContent: "center", borderRadius: 15, backgroundColor: theme.page },
    meta: { color: theme.muted, fontSize: 14, lineHeight: 20 },
    description: { color: theme.ink, fontSize: 14, lineHeight: 20 },
    tags: { flexDirection: "row", flexWrap: "wrap", gap: 5 },
    tag: { backgroundColor: theme.primarySubtle, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3, maxWidth: "100%" },
    tagText: { color: theme.primaryText, fontSize: 14, lineHeight: 20 },
  });
}
