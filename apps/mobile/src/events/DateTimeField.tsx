import { useCallback, useEffect, useRef, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useTranslation } from "react-i18next";
import { formatDisplayDate } from "@/events/eventSchedule";
import { dateFromSlot, slotFromDate } from "@/events/whenPreset";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { GradientButton } from "@/theme/ui";

/** en_GB and pt_BR both present day-first dates and 24-hour times. */
function clockLocale(language: string): string {
  return language === "ru" ? "ru_RU" : language === "pt-BR" ? "pt_BR" : language === "et" ? "et_EE" : "en_GB";
}

export function DateTimeField({ label, mode, value, onChange }: {
  label: string;
  mode: "date" | "time";
  value: string;
  onChange?: (value: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const stacked = useWindowDimensions().width < 360;
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(() => dateFromSlot(mode, value));
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  const display = mode === "date" ? formatDisplayDate(value) : value;

  const commit = useCallback((date: Date) => {
    setOpen(false);
    onChangeRef.current?.(slotFromDate(mode, date));
  }, [mode]);
  const dismiss = useCallback(() => setOpen(false), []);

  function openPicker() {
    setPending(dateFromSlot(mode, value));
    setOpen(true);
  }

  return (
    <View style={[styles.whenCell, stacked && styles.whenCellStacked]}>
      <Text style={styles.label}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={!onChange} onPress={openPicker} style={styles.pickerHost}>
        <Text style={styles.inputText}>{display}</Text>
      </Pressable>
      {open && Platform.OS === "android" ? (
        <DateTimePicker
          value={dateFromSlot(mode, value)}
          mode={mode}
          display={mode === "date" ? "calendar" : "clock"}
          is24Hour
          positiveButton={{ textColor: theme.primary }}
          onValueChange={(_event, date) => commit(date)}
          onDismiss={dismiss}
        />
      ) : null}
      {open && Platform.OS === "ios" ? (
        <Modal transparent visible animationType="fade" onRequestClose={dismiss}>
          <View style={styles.backdrop}>
            <Pressable accessible={false} onPress={dismiss} style={StyleSheet.absoluteFill} />
            <View style={styles.sheet} accessibilityViewIsModal>
              <Text accessibilityRole="header" style={styles.heading}>{label}</Text>
              <DateTimePicker
                value={pending}
                mode={mode}
                display="spinner"
                locale={clockLocale(i18n.language)}
                themeVariant={theme.scheme}
                textColor={theme.ink}
                accentColor={theme.primary}
                onValueChange={(_event, date) => setPending(date)}
              />
              <GradientButton label={t("createEvent.applyWhen")} onPress={() => commit(pending)} />
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    whenCell: { flexGrow: 1, flexShrink: 1, flexBasis: "46%", minWidth: 0, maxWidth: "100%", gap: 6 },
    whenCellStacked: { flexBasis: "auto", width: "100%" },
    label: { color: theme.ink, fontSize: 14, lineHeight: 20, fontWeight: "700" },
    pickerHost: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface, paddingHorizontal: 12, justifyContent: "center" },
    inputText: { color: theme.ink, fontSize: 16 },
    backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: theme.scrim },
    sheet: { width: "100%", padding: 12, paddingBottom: 28, gap: 8, borderTopLeftRadius: 18, borderTopRightRadius: 18, backgroundColor: theme.surface, ...theme.shadow },
    heading: { color: theme.ink, fontSize: 16, fontWeight: "700", padding: 12 },
  });
}
