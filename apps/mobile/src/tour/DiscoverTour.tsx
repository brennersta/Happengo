import { TourCreatePreview } from "./TourCreatePreview";
import { tourPreviewColors as lessonColors } from "./tourPreviewColors";
import { useReduceMotion } from "@/theme/useReduceMotion";
import { FullscreenDialog } from "@/navigation/FullscreenDialog";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentRef } from "react";
import { AccessibilityInfo, Animated, findNodeHandle, Image, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import Ionicons from "@expo/vector-icons/Ionicons";
import Svg, { Path } from "react-native-svg";
import { usePathname } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { phoneLayoutWidth } from "@/map/discoverChrome";
import { discoverMapStore } from "@/map/discoverMapStore";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import { GradientButton } from "@/theme/ui";
import { typography, type Palette } from "@/theme/theme";
import { measureTourAnchor, useAnchorRef } from "./tourAnchors";
import { measureTourTarget } from "./measureTarget";
import { frameMapHole, guidedFilterFooterHeight, holeFor, placeBubble, placeBubbleBeside, roundedCutout, spotlightPad, spotlightRadius, type Box } from "./tourLayout";
import { readTourSeen, writeTourSeen } from "./tourPersistence";
import { tourSession } from "./tourSession";
import { isDiscoverPath, tourStep, tourStepCount } from "./tourSteps";
import { tourStore } from "./tourStore";

export function DiscoverTour() {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const path = usePathname();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const map = useSyncExternalStore(discoverMapStore.subscribe, discoverMapStore.getSnapshot, discoverMapStore.getSnapshot);
  const replayNonce = useSyncExternalStore(tourSession.subscribe, tourSession.getReplayNonce, () => 0);
  const [handledReplay, setHandledReplay] = useState(replayNonce);
  const [decision, setDecision] = useState<"pending" | "intro" | "show" | "hide">("pending");
  const [index, setIndex] = useState(0);
  if (replayNonce !== handledReplay) {
    setHandledReplay(replayNonce);
    if (replayNonce !== 0) {
      setIndex(0);
      setDecision("intro");
    }
  }
  const [target, setTarget] = useState<{ index: number; box: Box | null; avoid: Box | null } | null>(null);
  const [bubbleHeight, setBubbleHeight] = useState(280);
  const bubbleRef = useAnchorRef();
  const bodyRef = useRef<ComponentRef<typeof Text>>(null);
  const step = tourStep(index);
  const total = tourStepCount();
  const previewLesson = step.id === "preview";
  const timingLesson = step.id === "when";
  const reduceMotion = useReduceMotion();
  const [filterDemoOpen, setFilterDemoOpen] = useState(false);
  const showingFilterDemo = step.id === "filters" && filterDemoOpen;
  const targetId = showingFilterDemo ? "apply" : step.target;
  const pointer = Platform.OS === "web" && typeof window !== "undefined" && window.matchMedia?.("(pointer: fine)")?.matches;
  const pointerCopy = step.id === "gesture" || step.id === "pins" || step.id === "preview" || step.id === "create";
  const body = t(pointer && pointerCopy ? `tour.${step.id}Pointer` : `tour.${step.id}`);
  const title = t(`tour.${step.id}Title`);
  const besidePanel = showingFilterDemo && Platform.OS === "web" && width >= phoneLayoutWidth;
  const compactFilter = showingFilterDemo && !besidePanel;
  const bottomCard = step.id === "search" || compactFilter;
  const onDiscover = isDiscoverPath(path);
  const visible = decision === "show" && onDiscover && map.ready;

  useEffect(() => {
    let alive = true;
    void readTourSeen(tourStore()).then((seen) => {
      if (alive) setDecision((current) => current === "pending" ? (seen ? "hide" : "intro") : current);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    tourSession.setActive(visible);
    return () => {
      tourSession.setStep(null);
      tourSession.setActive(false);
    };
  }, [visible]);

  useEffect(() => {
    if (visible) tourSession.setStep(showingFilterDemo ? "apply" : step.id);
  }, [step.id, showingFilterDemo, visible]);

  const dismiss = useCallback(() => {
    setFilterDemoOpen(false);
    setDecision("hide");
    void writeTourSeen(tourStore()).catch(() => {});
  }, []);

  const go = useCallback((next: number) => {
    setFilterDemoOpen(false);
    if (next >= tourStepCount()) {
      dismiss();
      return;
    }
    setIndex(tourStep(next).index);
  }, [dismiss]);

  useEffect(() => {
    if (!visible || step.id !== "filters" || showingFilterDemo) return;
    const timer = setTimeout(() => setFilterDemoOpen(true), 1800);
    return () => clearTimeout(timer);
  }, [visible, step.id, showingFilterDemo]);

  const advance = useCallback(() => {
    if (step.id === "filters" && !showingFilterDemo) setFilterDemoOpen(true);
    else go(index + 1);
  }, [step.id, showingFilterDemo, go, index]);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    const measure = () => {
      void Promise.all([
        measureTourTarget(targetId),
        besidePanel ? measureTourAnchor("filters-panel") : previewLesson ? measureTourTarget("pin") : null,
      ]).then(([box, avoid]) => {
        if (alive) {
          setTarget((previous) => previous?.index === index && sameBox(previous.box, box) && sameBox(previous.avoid, avoid) ? previous : { index, box, avoid });
        }
      });
    };
    measure();
    const timer = setInterval(measure, 120);
    if (Platform.OS !== "web") {
      return () => {
        alive = false;
        clearInterval(timer);
      };
    }
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("orientationchange", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [visible, index, targetId, width, height, besidePanel, previewLesson]);

  useEffect(() => {
    if (!visible) return;
    const node = bubbleRef.current as unknown as { focus?: () => void } | null;
    const focus = () => {
      if (Platform.OS === "web") {
        node?.focus?.();
      } else {
        const handle = findNodeHandle(bodyRef.current);
        if (handle != null) AccessibilityInfo.setAccessibilityFocus(handle);
      }
    };
    if (Platform.OS !== "web") {
      AccessibilityInfo.announceForAccessibility(`${t("tour.progress", { current: index + 1, total })}. ${title} ${body}`);
    }
    focus();
  }, [bubbleRef, visible, index, t, total, title, body]);

  useEffect(() => {
    if (!visible || Platform.OS !== "web") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        dismiss();
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        advance();
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        go(index - 1);
        return;
      }
      if (event.key !== "Tab") return;
      const root = bubbleRef.current as unknown as HTMLElement | null;
      if (!root) return;
      const items = [...root.querySelectorAll<HTMLElement>("button")].filter((item) => !item.hasAttribute("disabled"));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !root.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [advance, bubbleRef, dismiss, go, index, visible]);

  if (decision === "intro" && onDiscover) {
    return <FullscreenDialog visible onClose={dismiss} label={t("tour.introTitle")} transparent>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, paddingTop: Math.max(insets.top, 12), paddingBottom: Math.max(insets.bottom, 12), backgroundColor: theme.scrim }}>
        <Pressable accessible={false} focusable={false} style={StyleSheet.absoluteFill} onPress={dismiss} />
        <View accessibilityViewIsModal testID="welcome-card" style={styles.welcomeCard}>
          <ScrollView style={styles.welcomeScroll} contentContainerStyle={styles.welcomeContent}>
            <Text style={styles.welcomeWordmark}>happengo</Text>
            <Text ref={bodyRef} accessibilityRole="header" onLayout={() => {
              if (Platform.OS === "web") return;
              const handle = findNodeHandle(bodyRef.current);
              if (handle != null) AccessibilityInfo.setAccessibilityFocus(handle);
            }} style={styles.welcomeTitle}>{t("tour.introTitle")}</Text>
            <Text style={styles.welcomeBody}>{t("tour.introBody")}</Text>
            <Image
              source={require("../../assets/images/welcome.jpg")}
              accessibilityLabel={t("tour.introPhotoAlt")}
              resizeMode="cover"
              style={[styles.welcomePhoto, { height: Math.max(0, Math.min(290, height - insets.top - insets.bottom - 335)) }]}
            />
            <GradientButton tall label={t("tour.start")} onPress={() => setDecision("show")} />
            <Text testID="welcome-hint" style={styles.welcomeHint}>{t("tour.introHint")}</Text>
            <Pressable accessibilityRole="button" onPress={dismiss} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: theme.primaryText, fontSize: 16 }}>{t("tour.skipIntro")}</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </FullscreenDialog>;
  }
  if (!visible) return null;

  const safe = {
    top: Math.max(insets.top, 12),
    right: Math.max(insets.right, 12),
    bottom: Math.max(insets.bottom, 12),
    left: Math.max(insets.left, 12),
  };
  const maxBubbleWidth = width >= phoneLayoutWidth && (step.id === "details" || timingLesson) ? 500 : 360;
  const bubbleWidth = Math.min(maxBubbleWidth, Math.max(220, width - safe.left - safe.right));
  const targetBox = target?.index === index ? target.box : null;
  const mapHole = step.target === "map" && targetBox ? frameMapHole(targetBox, { width, height }) : null;
  const useScreenEdge = mapHole && mapHole.y < safe.top + bubbleHeight + 12
    && mapHole.y + mapHole.height + bubbleHeight + 12 > height - safe.bottom;
  const hole = !targetBox ? null : step.target === "map"
    ? useScreenEdge ? holeFor({ x: 0, y: 0, width, height }, 0, { width, height }) : mapHole
    : holeFor(targetBox, spotlightPad(targetId), { width, height });
  const placement = hole
    ? placeBubble({ hole, screen: { width, height }, bubble: { width: bubbleWidth, height: bubbleHeight }, safe })
    : { x: safe.left, y: Math.max(safe.top, height / 2 - bubbleHeight / 2) };
  const besideCard = Platform.OS === "web" && width >= 1000 && height <= 820 && step.id === "details";
  const sideAvoid = besidePanel && target?.index === index ? target.avoid : besideCard ? hole : null;
  const beside = hole && sideAvoid
    ? placeBubbleBeside({ hole, avoid: sideAvoid, screen: { width, height }, bubble: { width: bubbleWidth, height: bubbleHeight }, safe })
    : null;
  const position = beside ?? (bottomCard
    ? { x: (width - bubbleWidth) / 2, y: Math.max(safe.top, height - safe.bottom - bubbleHeight) }
    : placement);
  const selectedPin = previewLesson && target?.index === index ? target.avoid : null;
  const selectedPinHole = selectedPin ? holeFor(selectedPin, 6, { width, height }) : null;
  const separatePinHole = selectedPinHole && hole &&
    (selectedPinHole.y >= hole.y + hole.height || selectedPinHole.y + selectedPinHole.height <= hole.y)
    ? selectedPinHole : null;
  const dim = step.id === "search" || step.id === "pins" || compactFilter ? "transparent" : "rgba(21,21,21,0.70)";


  return (
    <View
      accessibilityViewIsModal
      pointerEvents="box-none"
      style={styles.host}
      testID="discover-tour"
      {...(Platform.OS === "web" ? webDialogProps() : {})}
    >
      <Dim color={dim} extraHole={separatePinHole} hole={besidePanel && beside ? sideAvoid ?? hole : hole} width={width} height={height} />
      {hole && step.id !== "gesture" && step.target !== "map" ? (
        <Pressable
          accessible={false}
          testID="tour-target-action"
          onPress={advance}
          style={[styles.blocker, { left: hole.x, top: hole.y, width: hole.width, height: hole.height }]}
        />
      ) : null}
      {hole ? <View pointerEvents="none" testID="tour-spotlight" style={[styles.ring, styles.lessonRing, (step.id === "pins" || step.target === "map") && styles.hiddenRing, { left: hole.x, top: hole.y, width: hole.width, height: hole.height, borderRadius: spotlightRadius(hole) }]} /> : null}
      {hole && !reduceMotion && step.id === "gesture" ? <GestureHint hole={hole} pointer={pointer} color={theme.primary} /> : null}
      {selectedPin ? <View pointerEvents="none" style={{ position: "absolute", left: selectedPin.x + selectedPin.width / 2 - 9, top: selectedPin.y - 16 }}>
        <Ionicons testID="tour-selected-pin-arrow" name="caret-down" size={18} color={lessonColors.coral} />
      </View> : null}
      {hole && !reduceMotion && ["search", "filters", "create"].includes(step.id)
        ? <SpotlightHint key={targetId} hole={hole} color={theme.primary} hand={!pointer} /> : null}
      <View
        ref={bubbleRef}
        testID="tour-bubble"
        accessibilityLabel={t("tour.progress", { current: index + 1, total })}
        onLayout={(event) => {
          const next = Math.ceil(event.nativeEvent.layout.height);
          setBubbleHeight((current) => (current === next ? current : next));
        }}
        style={[styles.bubble, styles.lessonBubble, compactFilter && styles.compactBubble, { left: position.x, top: position.y, width: beside?.width ?? bubbleWidth, ...(timingLesson ? { maxHeight: height - safe.top - safe.bottom } : {}) }]}
        {...(Platform.OS === "web" ? { tabIndex: -1 as const } : {})}
      >
        <Text accessibilityRole="header" nativeID="discover-tour-title" style={[styles.title, styles.lessonTitle, compactFilter && styles.compactTitle]}>{title}</Text>
        {timingLesson ? (
          <ScrollView style={styles.timingScroll} contentContainerStyle={styles.timingContent}>
            <Text ref={bodyRef} accessibilityLiveRegion="polite" style={[styles.body, styles.lessonText]}>{body}</Text>
            <TourCreatePreview />
          </ScrollView>
        ) : compactFilter ? null : <Text ref={bodyRef} accessibilityLiveRegion="polite" style={[styles.body, styles.lessonText]}>{body}</Text>}
        <View testID="tour-footer" style={[styles.footer, styles.lessonFooter, compactFilter && styles.compactFooter]}>
          <View testID="tour-progress-track" style={styles.progressTrack} accessibilityRole="progressbar"
            aria-valuemin={0} aria-valuemax={total} aria-valuenow={index + 1}
            aria-valuetext={t("tour.progress", { current: index + 1, total })}
            accessibilityValue={{ min: 0, max: total, now: index + 1, text: t("tour.progress", { current: index + 1, total }) }}>
            {Array.from({ length: total }, (_, segment) => (
              <View key={segment} style={[styles.progressSegment, segment <= index && styles.lessonSegmentActive]} />
            ))}
          </View>
          <View style={compactFilter ? styles.compactActions : undefined}>
            <View style={styles.primaryAction}>
              <Pressable accessibilityRole="button" onPress={advance} style={styles.lessonPrimary}>
                <Text style={styles.lessonPrimaryText}>{t(step.id === "finish" ? "tour.explore" : "tour.next")}</Text>
              </Pressable>
            </View>
            {step.id !== "finish" ? (
              <View testID="tour-actions" style={styles.actions}>
                {index > 0 ? <TourButton label={t("tour.back")} onPress={() => go(index - 1)} /> : null}
                <TourButton label={t("tour.skip")} onPress={dismiss} />
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

function sameBox(a: Box | null, b: Box | null): boolean {
  if (!a || !b) return a === b;
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

function GestureHint({ hole, pointer, color }: { hole: Box; pointer: boolean; color: string }) {
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const animation = Animated.timing(progress, { toValue: 3, duration: 3000, useNativeDriver: Platform.OS !== "web" });
    animation.start();
    return () => animation.stop();
  }, [progress]);
  const position = { position: "absolute" as const, left: hole.x + hole.width / 2 - 16, top: hole.y + hole.height / 2 - 16 };
  return <>
    <Animated.View pointerEvents="none" style={[position, {
      opacity: progress.interpolate({ inputRange: [0, 0.1, 1, 1.25, 3], outputRange: [0, 1, 1, 0, 0] }),
      transform: [{ translateX: progress.interpolate({ inputRange: [0, 1, 3], outputRange: [-45, 45, 45] }) }],
    }]}>
      <Ionicons name={pointer ? "move" : "hand-left"} size={32} color={color} />
    </Animated.View>
    {[-1, 1].map((side) => (
      <Animated.View key={side} testID="tour-pinch-hand" pointerEvents="none" style={[position, {
        opacity: progress.interpolate({ inputRange: [0, 1.3, 1.55, 2.5, 3], outputRange: [0, 0, 1, 1, 0] }),
        transform: [{ translateX: progress.interpolate({
          inputRange: [0, 1.55, 2.5, 3], outputRange: [side * 18, side * 18, side * 48, side * 48],
        }) }, { scaleX: -side }],
      }]}>
        <MaterialCommunityIcons name="hand-pointing-up" size={32} color={color} />
      </Animated.View>
    ))}
  </>;
}

function SpotlightHint({ hole, color, hand }: { hole: Box; color: string; hand: boolean }) {
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const animation = Animated.loop(Animated.timing(progress, { toValue: 1, duration: 1400, useNativeDriver: Platform.OS !== "web" }), { iterations: 3 });
    animation.start();
    return () => animation.stop();
  }, [progress]);
  return <Animated.View pointerEvents="none" style={{
    position: "absolute", left: hole.x, top: hole.y, width: hole.width, height: hole.height,
    borderRadius: spotlightRadius(hole), borderWidth: 2, borderColor: color,
    opacity: progress.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0.75, 0] }),
    transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }],
  }}>
    {hand ? <Ionicons name="hand-left" size={25} color={color}
      style={{ position: "absolute", right: 2, bottom: 1 }} /> : null}
  </Animated.View>;
}

function TourButton({ label, onPress }: { label: string; onPress: () => void }) {
  const styles = useThemedStyles(createStyles);
  return <Pressable accessibilityRole="button" onPress={onPress} style={styles.action}>
    <Text style={[styles.actionText, styles.lessonText]}>{label}</Text>
  </Pressable>;
}

function Dim({ hole, extraHole, color, width, height }: { hole: Box | null; extraHole?: Box | null; color: string; width: number; height: number }) {
  if (!hole) return <View pointerEvents="auto" style={[StyleSheet.absoluteFill, { backgroundColor: color }]} />;
  return (
    <>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width={width} height={height}>
          <Path d={roundedCutout(hole, width, height, extraHole)} fill={color} fillRule="evenodd" />
        </Svg>
      </View>
      <View pointerEvents="auto" style={{ position: "absolute", left: 0, top: 0, right: 0, height: hole.y }} />
      <View pointerEvents="auto" style={{ position: "absolute", left: 0, top: hole.y, width: hole.x, height: hole.height }} />
      <View pointerEvents="auto" style={{ position: "absolute", top: hole.y, left: hole.x + hole.width, right: 0, height: hole.height }} />
      <View pointerEvents="auto" style={{ position: "absolute", left: 0, top: hole.y + hole.height, right: 0, bottom: 0 }} />
    </>
  );
}

function webDialogProps() {
  return {
    dataSet: { discoverTour: "true" },
    ...({ role: "dialog", "aria-modal": true, "aria-labelledby": "discover-tour-title" } as object),
  };
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    host: { ...StyleSheet.absoluteFill, zIndex: 40 },
    blocker: { position: "absolute", backgroundColor: "transparent" },
    ring: { position: "absolute", borderWidth: 3, borderColor: "#FF7628" },
    footer: { backgroundColor: theme.surface, borderRadius: 12, padding: 8, gap: 4 },
    progressTrack: { flexDirection: "row", gap: 4 },
    progressSegment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: theme.muted },
    primaryAction: { alignSelf: "center", maxWidth: "100%" },
    actions: { flexDirection: "row", justifyContent: "center", gap: 12 },
    action: { minWidth: 44, minHeight: 44, justifyContent: "center", paddingHorizontal: 6 },
    actionText: { color: theme.muted, fontSize: 14, lineHeight: 20, fontWeight: "700", textAlign: "center" },
    bubble: {
      position: "absolute",
      gap: 12,
      padding: 18,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: theme.line,
      backgroundColor: theme.surfaceRaised,
      ...theme.shadow,
    },
    timingScroll: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
    timingContent: { gap: 8 },
    title: { ...typography.heading, color: theme.primaryText },
    body: { color: theme.ink, fontSize: 16, lineHeight: 22 },
    hiddenRing: { borderWidth: 0 },
    compactBubble: { padding: 8, gap: 4, maxHeight: guidedFilterFooterHeight },
    compactTitle: { fontSize: 16, lineHeight: 20 },
    compactFooter: { padding: 4 },
    compactActions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" },
    lessonRing: { borderColor: lessonColors.coral },
    lessonBubble: { backgroundColor: lessonColors.background, borderColor: lessonColors.footer },
    lessonTitle: { color: lessonColors.text },
    lessonText: { color: lessonColors.secondary },
    lessonFooter: { backgroundColor: lessonColors.footer },
    lessonSegmentActive: { backgroundColor: lessonColors.coral },
    lessonPrimary: { backgroundColor: lessonColors.coral, borderRadius: 10, paddingHorizontal: 16, minHeight: 44, justifyContent: "center" },
    lessonPrimaryText: { color: lessonColors.background, fontSize: 16, lineHeight: 22, fontWeight: "800" },
    welcomeCard: { width: "100%", maxWidth: 600, maxHeight: "100%", flexShrink: 1, overflow: "hidden", borderRadius: 18, backgroundColor: theme.surface },
    welcomeScroll: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
    welcomeContent: { padding: 18, gap: 8 },
    welcomeWordmark: { ...typography.heading, color: theme.primary, fontSize: 34, lineHeight: 40, textAlign: "center" },
    welcomeTitle: { ...typography.heading, color: theme.ink, textAlign: "center" },
    welcomeBody: { color: theme.ink, fontSize: 16, lineHeight: 22, textAlign: "center" },
    welcomePhoto: { width: "100%", borderRadius: 14 },
    welcomeHint: { color: theme.muted, fontSize: 14, lineHeight: 20, textAlign: "center" },
  });
}
