import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { EventWhenFields } from "@/events/EventWhenFields";
import { newEventWhen, selectDuration, selectScheduleLater } from "@/events/whenPreset";
import { EventTimingChoices } from "@/events/EventTimingChoices";
import { useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { useReduceMotion } from "@/theme/useReduceMotion";

export function TourCreatePreview() {
  const styles = useThemedStyles(createStyles);
  const reduceMotion = useReduceMotion();
  const [now] = useState(() => newEventWhen());
  const [later] = useState(() => selectScheduleLater(newEventWhen(new Date(Date.now() + 86_400_000))));
  const [draft, setDraft] = useState(now);
  useEffect(() => {
    if (reduceMotion) return;
    const schedule = setTimeout(() => setDraft(later), 1000);
    const select = setTimeout(() => setDraft(selectDuration(later, 60)), 2100);
    return () => { clearTimeout(schedule); clearTimeout(select); };
  }, [later, reduceMotion]);
  const shown = reduceMotion ? selectDuration(later, 60) : draft;
  return (
    <View testID="tour-create-form" style={styles.content}>
      <EventTimingChoices choice={shown.choice} duration={shown.duration}>
        <EventWhenFields draft={shown} />
      </EventTimingChoices>
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    content: { padding: 8, borderRadius: 12, backgroundColor: theme.surface },
  });
}
