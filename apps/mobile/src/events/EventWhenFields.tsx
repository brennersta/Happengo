import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { DateTimeField } from "./DateTimeField";
import type { WhenDraft } from "./whenPreset";

export function EventWhenFields({ draft, onStartDate, onStartTime, onEndDate, onEndTime }: {
  draft: WhenDraft;
  onStartDate?: (value: string) => void;
  onStartTime?: (value: string) => void;
  onEndDate?: (value: string) => void;
  onEndTime?: (value: string) => void;
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();

  if (draft.choice === "now") return <Text style={styles.helper}>{t("createEvent.startNowHelp")}</Text>;
  return (
    <View style={[styles.grid, width < 360 && styles.stacked]}>
      <DateTimeField label={t("createEvent.startDate")} mode="date" value={draft.start.date} onChange={onStartDate} />
      <DateTimeField label={t("createEvent.startTime")} mode="time" value={draft.start.time} onChange={onStartTime} />
      <DateTimeField label={t("createEvent.endDate")} mode="date" value={draft.end.date} onChange={onEndDate} />
      <DateTimeField label={t("createEvent.endTime")} mode="time" value={draft.end.time} onChange={onEndTime} />
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, minWidth: 0, width: "100%" },
    stacked: { flexDirection: "column" },
    helper: { color: theme.muted, fontSize: 14, lineHeight: 20 },
  });
}
