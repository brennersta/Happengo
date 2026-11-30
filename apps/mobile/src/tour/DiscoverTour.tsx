import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { usePathname } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { discoverMapStore } from "@/map/discoverMapStore";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import { useFocusVisible } from "@/theme/useFocusVisible";
import { focusRing, type Palette } from "@/theme/theme";
import { useAnchorRef } from "./tourAnchors";
import { measureTourTarget } from "./measureTarget";
import { frameMapHole, holeFor, placeBubble, spotlightPad, type Box } from "./tourLayout";
import { readTourSeen, writeTourSeen } from "./tourPersistence";
import { tourSession } from "./tourSession";
import { isDiscoverPath, tourStep, tourStepCount } from "./tourSteps";
import { tourStore } from "./tourStore";

/**
 * First-run coach marks over Discover. The hole is recomputed while the tour
 * is open so resize and rotation keep the spotlight on the real control.
 * Nothing here animates, so reduced motion needs no extra path.
 */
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
  const [decision, setDecision] = useState<"pending" | "show" | "hide">("pending");
  const [index, setIndex] = useState(0);
  if (replayNonce !== handledReplay) {
    setHandledReplay(replayNonce);
    if (replayNonce !== 0) {
      setIndex(0);
      setDecision("show");
    }
  }
  const [targetBox, setTargetBox] = useState<Box | null>(null);
  const [bubbleHeight, setBubbleHeight] = useState(280);
  const bubbleRef = useAnchorRef();
  const step = tourStep(index);
  const total = tourStepCount();
  const onDiscover = isDiscoverPath(path);
  const visible = decision === "show" && onDiscover && map.ready && !map.listOpen;

  useEffect(() => {
    let alive = true;
    void readTourSeen(tourStore()).then((seen) => {
      if (alive) setDecision(seen ? "hide" : "show");
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    tourSession.setActive(visible);
    return () => tourSession.setActive(false);
  }, [visible]);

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
      void measureTourTarget(step.target).then((box) => {
        if (alive) setTargetBox(box);
      });
    };
    measure();
    const timer = setInterval(measure, 400);
    if (Platform.OS !== "web") {
      return () => {
        alive = false;
        clearInterval(timer);
      };
    }
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("orientationchange", measure);
    };
  }, [visible, step.target, width, height]);

  useEffect(() => {
    if (!visible) return;
    const node = bubbleRef.current as unknown as { focus?: () => void } | null;
    const focus = () => node?.focus?.();
    focus();
    const timer = setTimeout(focus, 50);
    return () => clearTimeout(timer);
  }, [bubbleRef, visible, index]);

  useEffect(() => {
    if (!visible || Platform.OS !== "web") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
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

  if (!visible) return null;

  const safe = {
    top: Math.max(insets.top, 12),
    right: Math.max(insets.right, 12),
    bottom: Math.max(insets.bottom, 12),
    left: Math.max(insets.left, 12),
  };
  const bubbleWidth = Math.min(360, Math.max(220, width - safe.left - safe.right));
  const hole = !targetBox ? null : step.target === "map"
    ? frameMapHole(targetBox, { width, height })
    : holeFor(targetBox, spotlightPad(step.target), { width, height });
  const position = hole
    ? placeBubble({ hole, screen: { width, height }, bubble: { width: bubbleWidth, height: bubbleHeight }, safe })
    : { x: safe.left, y: Math.max(safe.top, height / 2 - bubbleHeight / 2) };
  const dim = theme.scheme === "dark" ? "rgba(0,0,0,0.78)" : "rgba(20,33,61,0.68)";
  const body = t(`tour.${step.id}`);

  return (
    <View
      accessibilityViewIsModal
      pointerEvents="box-none"
      style={styles.host}
      testID="discover-tour"
      {...(Platform.OS === "web" ? webDialogProps() : {})}
    >
      <Dim color={dim} hole={hole} />
      {hole ? <View pointerEvents="auto" style={[styles.blocker, { left: hole.x, top: hole.y, width: hole.width, height: hole.height }]} /> : null}
      {hole ? <View pointerEvents="none" testID="tour-spotlight" style={[styles.ring, { left: hole.x, top: hole.y, width: hole.width, height: hole.height, borderColor: theme.primary }]} /> : null}
      <View
        ref={bubbleRef}
        accessibilityLabel={t("tour.progress", { current: index + 1, total })}
        onLayout={(event) => {
          const next = Math.ceil(event.nativeEvent.layout.height);
          setBubbleHeight((current) => (current === next ? current : next));
        }}
        style={[styles.bubble, { left: position.x, top: position.y, width: bubbleWidth }]}
        {...(Platform.OS === "web" ? { tabIndex: -1 as const } : {})}
      >
        <Text style={styles.progress}>{t("tour.progress", { current: index + 1, total })}</Text>
        <Text accessibilityLiveRegion="polite" nativeID="discover-tour-body" style={styles.body}>{body}</Text>
        <TourButton label={t("tour.next")} onPress={() => go(index + 1)} primary />
        {index > 0 ? <TourButton label={t("tour.back")} onPress={() => go(index - 1)} /> : null}
        <TourButton label={t("tour.skip")} onPress={dismiss} />
      </View>
    </View>
  );
}

function TourButton({ label, onPress, primary = false }: { label: string; onPress: () => void; primary?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const theme = useTheme();
  const focus = useFocusVisible();
  return (
    <Pressable
      accessibilityRole="button"
      onBlur={focus.onBlur}
      onFocus={focus.onFocus}
      onPress={onPress}
      style={[styles.button, primary ? styles.primary : styles.secondary, focus.focusVisible && focusRing(theme.focus)]}
    >
      <Text style={[styles.buttonText, primary ? styles.primaryText : styles.secondaryText]}>{label}</Text>
    </Pressable>
  );
}

function Dim({ hole, color }: { hole: Box | null; color: string }) {
  if (!hole) return <View pointerEvents="auto" style={[StyleSheet.absoluteFill, { backgroundColor: color }]} />;
  return (
    <>
      <View pointerEvents="auto" style={{ position: "absolute", left: 0, top: 0, right: 0, height: Math.max(0, hole.y), backgroundColor: color }} />
      <View pointerEvents="auto" style={{ position: "absolute", left: 0, top: hole.y, width: Math.max(0, hole.x), height: hole.height, backgroundColor: color }} />
      <View pointerEvents="auto" style={{ position: "absolute", top: hole.y, left: hole.x + hole.width, right: 0, height: hole.height, backgroundColor: color }} />
      <View pointerEvents="auto" style={{ position: "absolute", left: 0, top: hole.y + hole.height, right: 0, bottom: 0, backgroundColor: color }} />
    </>
  );
}

function webDialogProps() {
  return {
    dataSet: { discoverTour: "true" },
    ...({ role: "dialog", "aria-modal": true, "aria-labelledby": "discover-tour-body" } as object),
  };
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    host: { ...StyleSheet.absoluteFill, zIndex: 40 },
    blocker: { position: "absolute", backgroundColor: "transparent" },
    ring: { position: "absolute", borderWidth: 3, borderRadius: 18 },
    bubble: {
      position: "absolute",
      gap: 12,
      padding: 18,
      borderRadius: 18,
      borderWidth: 2,
      borderColor: theme.ink,
      backgroundColor: theme.surface,
      ...theme.shadow,
    },
    progress: { color: theme.primaryText, fontSize: 16, fontWeight: "800" },
    body: { color: theme.ink, fontSize: 20, lineHeight: 28, fontWeight: "600" },
    button: { minHeight: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, paddingVertical: 12 },
    primary: { backgroundColor: theme.primary },
    secondary: { backgroundColor: theme.surface, borderWidth: 2, borderColor: theme.ink },
    buttonText: { fontSize: 18, fontWeight: "800" },
    primaryText: { color: theme.onPrimary },
    secondaryText: { color: theme.ink },
  });
}
