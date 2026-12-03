import { FullscreenDialog } from "@/navigation/FullscreenDialog";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentRef } from "react";
import { AccessibilityInfo, Animated, findNodeHandle, Image, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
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
import { frameMapHole, holeFor, placeBubble, placeBubbleBeside, roundedCutout, spotlightPad, spotlightRadius, type Box } from "./tourLayout";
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
  const pointer = Platform.OS === "web" && typeof window !== "undefined" && window.matchMedia?.("(pointer: fine)")?.matches;
  const pointerCopy = step.id === "gesture" || step.id === "pins" || step.id === "preview" || step.id === "apply" || step.id === "create";
  const body = t(pointer && pointerCopy ? `tour.${step.id}Pointer` : `tour.${step.id}`);
  const title = t(`tour.${step.id}Title`);
  const besidePanel = step.id === "apply" && Platform.OS === "web" && width >= phoneLayoutWidth;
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
    if (visible) tourSession.setStep(step.id);
  }, [step.id, visible]);

  const dismiss = useCallback(() => {
    setDecision("hide");
    void writeTourSeen(tourStore()).catch(() => {});
  }, []);

  const go = useCallback((next: number) => {
    if (next >= tourStepCount()) {
      dismiss();
      return;
    }
    setIndex(tourStep(next).index);
  }, [dismiss]);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    const measure = () => {
      void Promise.all([
        measureTourTarget(step.target),
        besidePanel ? measureTourAnchor("filters-panel") : null,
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
  }, [visible, index, step.target, width, height, besidePanel]);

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
        go(index + 1);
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
  }, [bubbleRef, dismiss, go, index, visible]);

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
  const bubbleWidth = Math.min(360, Math.max(220, width - safe.left - safe.right));
  const targetBox = target?.index === index ? target.box : null;
  const mapHole = step.target === "map" && targetBox ? frameMapHole(targetBox, { width, height }) : null;
  const useScreenEdge = mapHole && mapHole.y < safe.top + bubbleHeight + 12
    && mapHole.y + mapHole.height + bubbleHeight + 12 > height - safe.bottom;
  const hole = !targetBox ? null : step.target === "map"
    ? useScreenEdge ? holeFor({ x: 0, y: 0, width, height }, 0, { width, height }) : mapHole
    : holeFor(targetBox, spotlightPad(step.target), { width, height });
  const placement = hole
    ? placeBubble({ hole, screen: { width, height }, bubble: { width: bubbleWidth, height: bubbleHeight }, safe })
    : { x: safe.left, y: Math.max(safe.top, height / 2 - bubbleHeight / 2) };
  const beside = besidePanel && hole && target?.index === index && target.avoid
    ? placeBubbleBeside({ hole, avoid: target.avoid, screen: { width, height }, bubble: { width: bubbleWidth, height: bubbleHeight }, safe })
    : null;
  const position = beside ?? (step.id === "apply" && !besidePanel && hole && safe.top + bubbleHeight + 12 < hole.y
    ? { ...placement, y: safe.top }
    : placement);
  const dim = step.id === "apply"
    ? "rgba(0,0,0,0.36)"
    : theme.scheme === "dark" ? "rgba(0,0,0,0.78)" : "rgba(20,33,61,0.68)";


  return (
    <View
      accessibilityViewIsModal
      pointerEvents="box-none"
      style={styles.host}
      testID="discover-tour"
      {...(Platform.OS === "web" ? webDialogProps() : {})}
    >
      <Dim color={dim} hole={beside ? target?.avoid ?? hole : hole} width={width} height={height} />
      {hole && step.id !== "gesture" ? (
        <Pressable
          accessible={false}
          testID="tour-target-action"
          onPress={() => go(index + 1)}
          style={[styles.blocker, { left: hole.x, top: hole.y, width: hole.width, height: hole.height }]}
        />
      ) : null}
      {hole ? <View pointerEvents="none" testID="tour-spotlight" style={[styles.ring, { left: hole.x, top: hole.y, width: hole.width, height: hole.height, borderRadius: spotlightRadius(hole) }]} /> : null}
      {hole && !pointer && step.id === "gesture" ? <GestureHint hole={hole} /> : null}
      <View
        ref={bubbleRef}
        testID="tour-bubble"
        accessibilityLabel={t("tour.progress", { current: index + 1, total })}
        onLayout={(event) => {
          const next = Math.ceil(event.nativeEvent.layout.height);
          setBubbleHeight((current) => (current === next ? current : next));
        }}
        style={[styles.bubble, { left: position.x, top: position.y, width: beside?.width ?? bubbleWidth }]}
        {...(Platform.OS === "web" ? { tabIndex: -1 as const } : {})}
      >
        <Text style={styles.progress}>{t("tour.progress", { current: index + 1, total })}</Text>
        <Text accessibilityRole="header" nativeID="discover-tour-title" style={styles.title}>{title}</Text>
        <Text ref={bodyRef} accessibilityLiveRegion="polite" style={styles.body}>{body}</Text>
        <View style={styles.actions}>
          {index > 0 ? <TourButton label={t("tour.back")} onPress={() => go(index - 1)} /> : null}
          <TourButton label={t("tour.skip")} onPress={dismiss} />
          <TourButton label={t("tour.next")} onPress={() => go(index + 1)} primary />
        </View>
      </View>
    </View>
  );
}

function sameBox(a: Box | null, b: Box | null): boolean {
  if (!a || !b) return a === b;
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

function GestureHint({ hole }: { hole: Box }) {
  const [offset] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let active = true;
    const motion = Animated.loop(Animated.sequence([
      Animated.timing(offset, { toValue: 34, duration: 800, useNativeDriver: false }),
      Animated.timing(offset, { toValue: 0, duration: 600, useNativeDriver: false }),
    ]));
    const update = (reduce: boolean) => {
      if (!active) return;
      if (reduce) {
        motion.stop();
        offset.setValue(0);
      } else {
        motion.start();
      }
    };
    void AccessibilityInfo.isReduceMotionEnabled().then(update);
    const listener = AccessibilityInfo.addEventListener("reduceMotionChanged", update);
    return () => {
      active = false;
      listener.remove();
      motion.stop();
    };
  }, [offset]);
  return (
    <Animated.View pointerEvents="none" style={{
      position: "absolute",
      left: hole.x + hole.width / 2 - 30,
      top: hole.y + hole.height / 2 - 24,
      transform: [{ translateX: offset }],
    }}>
      <Ionicons name="hand-left" size={40} color="#FF6B4A" />
    </Animated.View>
  );
}

function TourButton({ label, onPress, primary = false }: { label: string; onPress: () => void; primary?: boolean }) {
  return <GradientButton label={label} onPress={onPress} tall variant={primary ? "primary" : "tonal"} />;
}

function Dim({ hole, color, width, height }: { hole: Box | null; color: string; width: number; height: number }) {
  if (!hole) return <View pointerEvents="auto" style={[StyleSheet.absoluteFill, { backgroundColor: color }]} />;
  return (
    <>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width={width} height={height}>
          <Path d={roundedCutout(hole, width, height)} fill={color} fillRule="evenodd" />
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
    ring: { position: "absolute", borderWidth: 3, borderColor: "#FF6B4A" },
    actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, justifyContent: "space-between" },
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
    progress: { color: theme.primaryText, ...typography.progress },
    title: { ...typography.heading, color: theme.ink },
    body: { color: theme.ink, fontSize: 16, lineHeight: 22 },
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
