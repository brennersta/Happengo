import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { PanResponder, Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { mapPopupPanelWidth, mapPopupPlacement, mapPopupTabClearance } from "./mapPopupLayout";
import { popupPresence } from "./popupPresence";

export function usePopupSheet() {
  const { width } = useWindowDimensions();
  return mapPopupPlacement(width) === "sheet";
}

export function MapPopup({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { width } = useWindowDimensions();
  const sheet = mapPopupPlacement(width) === "sheet";
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const [drag, setDrag] = useState(0);

  const close = useCallback(() => {
    if (onClose) {
      onClose();
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/" as never);
  }, [onClose, router]);

  useEffect(() => popupPresence.mount(), []);

  useEffect(() => {
    const node = cardRef.current as unknown as { focus?: () => void } | null;
    node?.focus?.();
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => sheet && gesture.dy > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderMove: (_, gesture) => {
      if (sheet) setDrag(Math.max(0, gesture.dy));
    },
    onPanResponderRelease: (_, gesture) => {
      if (!sheet) return;
      if (gesture.dy > 90 || gesture.vy > 0.75) close();
      else setDrag(0);
    },
  });

  return (
    <View pointerEvents="box-none" style={styles.host} {...webData("mapPopup", "true")}>
      <Pressable accessibilityLabel={t("popup.close")} onPress={close} style={[StyleSheet.absoluteFill, { backgroundColor: theme.scrim }]} />
      <View
        ref={cardRef}
        style={[
          styles.card,
          sheet ? styles.sheet : styles.panel,
          { transform: [{ translateY: drag }] },
        ]}
        {...(Platform.OS === "web" ? { tabIndex: -1 as const } : {})}
      >
        <View
          accessibilityLabel={sheet ? t("popup.drag") : undefined}
          accessibilityRole={sheet ? "adjustable" : undefined}
          style={styles.handleRow}
          {...(sheet ? pan.panHandlers : {})}
        >
          {sheet ? <View style={styles.handle} /> : <View />}
          <Pressable accessibilityLabel={t("popup.close")} accessibilityRole="button" onPress={close} style={styles.close}>
            <Ionicons name="close" size={22} color={theme.ink} />
          </Pressable>
        </View>
        <View style={styles.body}>{children}</View>
      </View>
    </View>
  );
}

function webData(key: string, value: string) {
  return Platform.OS === "web" ? { dataSet: { [key]: value } } : {};
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    host: { flex: 1 },
    card: { backgroundColor: theme.surface, borderRadius: 18, overflow: "hidden", ...({ outlineStyle: "none", outlineWidth: 0 } as object), ...theme.shadow },
    sheet: {
      position: "absolute",
      left: 8,
      right: 8,
      top: 36,
      bottom: mapPopupTabClearance,
    },
    panel: {
      position: "absolute",
      top: 16,
      right: 16,
      bottom: mapPopupTabClearance,
      width: mapPopupPanelWidth,
      maxWidth: "94%",
    },
    handleRow: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
    handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: theme.line },
    close: { position: "absolute", right: 8, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    body: { flex: 1, minHeight: 0 },
  });
}
