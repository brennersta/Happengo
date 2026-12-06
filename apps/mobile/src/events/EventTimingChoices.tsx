import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { Chip } from "@/theme/ui";
import { DURATION_PRESETS, type DurationPreset } from "./whenPreset";

type Choice = "now" | "later";

export function EventTimingChoices({ choice, duration, onChoice, onDuration, children, required = false }: {
  choice: Choice;
  duration: number | null;
  onChoice?: (choice: Choice) => void;
  onDuration?: (duration: number) => void;
  children?: ReactNode;
  required?: boolean;
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.section}>
      <Text style={styles.label}>{t("createEvent.when")}{required ? <Text style={styles.required}> *</Text> : null}</Text>
      <View accessibilityRole="radiogroup" style={styles.modeRow} testID="create-when">
        {(["now", "later"] as const).map((option) => (
          <Pressable key={option} accessibilityRole="radio"
            accessibilityState={{ checked: choice === option }}
            aria-checked={choice === option}
            disabled={!onChoice} onPress={() => onChoice?.(option)}
            style={[styles.mode, choice === option && styles.modeOn]}>
            <Text style={[styles.modeText, choice === option && styles.modeTextOn]}>
              {t(option === "now" ? "createEvent.startNow" : "createEvent.scheduleLater")}
            </Text>
          </Pressable>
        ))}
      </View>
      {children}
      <Text style={styles.label}>{t("createEvent.duration")}</Text>
      <View testID="create-durations" style={styles.section}>
        {[DURATION_PRESETS.slice(0, 3), DURATION_PRESETS.slice(3)].map((row) => (
          <View key={row[0]} style={styles.modeRow}>
            {row.map((minutes) => (
              <View key={minutes} style={styles.durationCell}>
                <Chip label={durationLabel(t, minutes)} selected={duration === minutes}
                  onPress={onDuration ? () => onDuration(minutes) : undefined} />
              </View>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

function durationLabel(t: (key: string) => string, minutes: DurationPreset): string {
  const keys = { 15: "minutes15", 30: "minutes30", 60: "hour1", 120: "hours2", 240: "hours4", 360: "hours6" };
  return t(`createEvent.${keys[minutes]}`);
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    section: { gap: 8 },
    required: { color: theme.danger },
    label: { color: theme.ink, fontSize: 14, lineHeight: 20, fontWeight: "700" },
    modeRow: { flexDirection: "row", gap: 8 },
    mode: { flex: 1, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, paddingVertical: 8 },
    modeOn: { backgroundColor: theme.primary, borderColor: theme.primary },
    modeText: { color: theme.ink, fontSize: 14, lineHeight: 20, fontWeight: "700", textAlign: "center" },
    modeTextOn: { color: theme.onPrimary },
    durationCell: { flex: 1, minWidth: 0 },
  });
}
