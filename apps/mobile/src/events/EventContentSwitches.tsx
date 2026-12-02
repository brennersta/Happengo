import { Alert, Platform, StyleSheet, Switch, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";

export type ContentSettings = { photosEnabled: boolean; commentsEnabled: boolean };

export function EventContentSwitches({ value, onChange, confirm, disabled }: {
  value: ContentSettings;
  onChange: (value: ContentSettings) => void;
  confirm?: boolean;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return <View style={styles.group}>
    {(["photosEnabled", "commentsEnabled"] as const).map((field) => <View key={field} style={styles.row}>
      <View style={styles.copy}>
        <Text style={styles.label}>{t(`eventSettings.${field}`)}</Text>
        <Text style={styles.help}>{t(`eventSettings.${field}Help`)}</Text>
      </View>
      <Switch accessibilityLabel={t(`eventSettings.${field}`)} disabled={disabled} value={value[field]}
        trackColor={{ true: theme.primary }} onValueChange={(enabled) => {
          const apply = () => onChange({ ...value, [field]: enabled });
          if (enabled || !confirm) apply();
          else if (Platform.OS === "web") {
            if (window.confirm(t(`eventSettings.${field}Confirm`))) apply();
          } else {
            Alert.alert(t("eventSettings.title"), t(`eventSettings.${field}Confirm`), [
              { text: t("eventSettings.keep"), style: "cancel" },
              { text: t("eventSettings.hide"), onPress: apply },
            ]);
          }
        }} />
    </View>)}
  </View>;
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    group: { gap: 12 },
    row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
    copy: { flex: 1, gap: 3 },
    label: { color: theme.ink, fontSize: 16, fontWeight: "700" },
    help: { color: theme.muted, fontSize: 14 },
  });
}
