import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { EventTimingChoices } from "@/events/EventTimingChoices";
import { useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { useReduceMotion } from "@/theme/useReduceMotion";

export function TourCreatePreview() {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const reduceMotion = useReduceMotion();
  const [scheduled, setScheduled] = useState(false);
  const [duration, setDuration] = useState(120);
  const [date] = useState(() => Date.now() + 86_400_000);
  useEffect(() => {
    if (reduceMotion) return;
    const schedule = setTimeout(() => setScheduled(true), 850);
    const selectDuration = setTimeout(() => setDuration(60), 1700);
    return () => { clearTimeout(schedule); clearTimeout(selectDuration); };
  }, [reduceMotion]);
  const later = reduceMotion || scheduled;
  const formattedDate = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium", timeZone: "Europe/Tallinn",
  }).format(date);
  return (
    <View testID="tour-create-form" style={styles.content}>
      <EventTimingChoices choice={later ? "later" : "now"} duration={reduceMotion ? 60 : duration}>
        <Text testID="tour-timing-date" style={styles.date}>
          {later ? formattedDate : t("createEvent.startNow")}
        </Text>
      </EventTimingChoices>
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    content: { padding: 8, borderRadius: 12, backgroundColor: theme.surface },
    date: { color: theme.ink, fontSize: 14, lineHeight: 20, paddingVertical: 4 },
  });
}
