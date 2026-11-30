import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";

export function Placeholder({ titleKey, bodyKey }: { titleKey: string; bodyKey: string }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.fill}>
      <Text style={styles.title}>{t(titleKey)}</Text>
      <Text style={styles.body}>{t(bodyKey)}</Text>
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    fill: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: 24,
      paddingBottom: 110,
      backgroundColor: theme.page,
    },
    title: {
      fontSize: 22,
      fontWeight: "600",
      color: theme.ink,
      marginBottom: 8,
    },
    body: {
      fontSize: 16,
      lineHeight: 22,
      textAlign: "center",
      color: theme.muted,
    },
  });
}
