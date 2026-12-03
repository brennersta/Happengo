import { useEffect, useState } from "react";
import { useReduceMotion } from "@/theme/useReduceMotion";
import { Platform, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useTranslation } from "react-i18next";
import { DateTimeField } from "@/events/DateTimeField";
import { EventTimingChoices } from "@/events/EventTimingChoices";
import { mapPopupPlacement } from "@/navigation/mapPopupLayout";
import { MapPopup } from "@/navigation/MapPopup";
import { useThemedStyles } from "@/theme/ThemeProvider";
import { typography, type Palette } from "@/theme/theme";
import { useAnchorRef, useTourAnchor } from "./tourAnchors";

export function TourCreatePreview() {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const dialog = mapPopupPlacement(width, Platform.OS === "web", "tour") === "dialog";
  const ref = useAnchorRef();
  const reduceMotion = useReduceMotion();
  const [scheduled, setScheduled] = useState(false);
  const [duration, setDuration] = useState(120);
  const [date] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  useEffect(() => {
    if (reduceMotion) return;
    const schedule = setTimeout(() => setScheduled(true), 850);
    const selectDuration = setTimeout(() => setDuration(60), 1700);
    return () => { clearTimeout(schedule); clearTimeout(selectDuration); };
  }, [reduceMotion]);
  useTourAnchor("when", ref);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} testID="tour-create-form">
      <MapPopup dialog="tour" onClose={() => {}}>
        <View ref={dialog ? ref : undefined} collapsable={false} style={styles.content}>
          <Text testID="tour-card-title" style={styles.title}>{t("createEvent.heading")}</Text>
          <Text style={styles.text}>{t("tour.example")}</Text>
          <View ref={dialog ? undefined : ref} collapsable={false} testID="tour-when" style={styles.section}>
            <EventTimingChoices choice={scheduled ? "later" : "now"} duration={duration}>
              {scheduled ? <DateTimeField label={t("createEvent.startDate")} mode="date" value={date} onChange={() => {}} /> : null}
            </EventTimingChoices>
          </View>
        </View>
      </MapPopup>
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    content: { padding: 18, gap: 8 },
    title: { color: theme.ink, ...typography.heading },
    text: { color: theme.ink, fontSize: 15 },
    section: { gap: 8, padding: 5 },
  });
}
