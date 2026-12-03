import { useEffect, useState } from "react";
import { Animated, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { previewPlacement } from "@/map/previewPlacement";
import type { MapPoint } from "@/map/types";
import { useReduceMotion } from "@/theme/useReduceMotion";
import { useAnchorRef, useTourAnchor } from "./tourAnchors";
import { tourPreviewColors as colors } from "./tourPreviewColors";

export function TourMarkerPreview({ pin, mapSize, topInset, bottomInset }: {
  pin: MapPoint;
  mapSize: { width: number; height: number };
  topInset: number;
  bottomInset: number;
}) {
  const { t } = useTranslation();
  const reduceMotion = useReduceMotion();
  const [offset] = useState(() => new Animated.Value(0));
  const [height, setHeight] = useState(200);
  const anchor = useAnchorRef();
  useTourAnchor("preview", anchor);
  const { left, top, width, maxHeight } = previewPlacement(pin, mapSize, height, topInset, bottomInset, 56);

  useEffect(() => {
    offset.setValue(reduceMotion ? 0 : 32);
    if (reduceMotion) return;
    const animation = Animated.timing(offset, {
      toValue: 0, duration: 300, useNativeDriver: Platform.OS !== "web",
    });
    animation.start();
    return () => animation.stop();
  }, [offset, reduceMotion]);

  return (
    <View pointerEvents="none" style={styles.layer}>
      <View ref={anchor} collapsable={false} testID="tour-preview" style={{ position: "absolute", left, top, width, maxHeight }}
        onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}>
        <Animated.View style={[styles.card, { maxHeight, transform: [{ translateY: offset }] }]}>
          <ScrollView contentContainerStyle={styles.content} style={{ maxHeight }}>
            <Text style={styles.category}>{t("tour.previewCategory")}</Text>
            <Text style={styles.title}>{t("tour.previewEventName")}</Text>
            <Text style={styles.secondary}>{t("tour.previewEventTime")} · {t("tour.previewEventPlace")}</Text>
            <Text style={styles.secondary}>{t("tour.previewEventDescription")}</Text>
            <View style={styles.action}><Text style={styles.actionText}>{t("discover.viewEvent")}</Text></View>
          </ScrollView>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFillObject, zIndex: 3 },
  card: { borderRadius: 16, overflow: "hidden", backgroundColor: colors.card, borderWidth: 1, borderColor: colors.footer },
  content: { padding: 12, gap: 5 },
  category: { color: colors.coral, fontWeight: "800", fontSize: 14, lineHeight: 20 },
  title: { color: colors.text, fontSize: 20, lineHeight: 26, fontWeight: "800" },
  secondary: { color: colors.secondary, fontSize: 14, lineHeight: 20 },
  action: { backgroundColor: colors.coral, borderRadius: 10, paddingVertical: 8, alignItems: "center", marginTop: 4 },
  actionText: { color: colors.background, fontWeight: "800", fontSize: 14, lineHeight: 20 },
});
