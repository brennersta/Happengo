import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { locales, resolveLocale, saveLocale, type AppLocale } from "./index";

export function LanguageSwitch({ variant = "buttons" }: { variant?: "buttons" | "compact" }) {
  const { t, i18n: current } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [error, setError] = useState(false);
  const [locale, setLocale] = useState<AppLocale>(() => resolveLocale(current.resolvedLanguage ?? current.language));
  const compact = variant === "compact";

  useEffect(() => {
    const sync = (language: string) => setLocale(resolveLocale(language));
    current.on("languageChanged", sync);
    return () => {
      current.off("languageChanged", sync);
    };
  }, [current]);

  async function select(next: AppLocale) {
    if (next === locale) return;
    setError(false);
    try {
      await saveLocale(next);
      await current.changeLanguage(next);
    } catch {
      setError(true);
    }
  }

  return (
    <View style={compact ? styles.compactBlock : styles.block}>
      {compact ? null : <Text style={styles.label}>{t("profile.language")}</Text>}
      <View accessibilityLabel={t("profile.language")} accessibilityRole="radiogroup" style={compact ? styles.compactRow : styles.row}>
        {compact ? <Ionicons accessibilityElementsHidden importantForAccessibility="no" name="globe-outline" size={18} color={theme.ink} /> : null}
        {locales.map((item, index) => (
          <View key={item} style={compact ? styles.compactChoice : styles.choice}>
            {compact && index > 0 ? <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.dot}>·</Text> : null}
            <Pressable
              accessibilityLabel={t(`profile.languages.${item}`)}
              accessibilityRole="radio"
              accessibilityState={{ checked: locale === item }}
              aria-checked={locale === item}
              onPress={() => void select(item)}
              style={[compact ? styles.compactButton : styles.button, !compact && locale === item && styles.buttonSelected]}
            >
              <Text style={[compact ? styles.compactText : styles.buttonText, locale === item && (compact ? styles.compactTextSelected : styles.buttonTextSelected)]}>
                {compact ? t(`profile.languageShort.${item}`) : t(`profile.languages.${item}`)}
              </Text>
            </Pressable>
          </View>
        ))}
      </View>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{t("profile.languageError")}</Text> : null}
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    block: { gap: 8 },
    compactBlock: { alignSelf: "flex-start" },
    label: { color: theme.ink, fontSize: 14, fontWeight: "600", marginTop: 8 },
    row: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
    choice: { flexGrow: 1, minWidth: 70 },
    button: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "center", borderRadius: 10, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface, paddingHorizontal: 8 },
    buttonSelected: { borderColor: theme.primary, backgroundColor: theme.primarySubtle },
    buttonText: { color: theme.muted, fontWeight: "600" },
    buttonTextSelected: { color: theme.primaryText },
    compactRow: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 2, borderRadius: 22, backgroundColor: theme.surface, paddingLeft: 10, paddingRight: 4, ...theme.shadow },
    compactChoice: { flexDirection: "row", alignItems: "center" },
    compactButton: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, paddingHorizontal: 6 },
    compactText: { color: theme.muted, fontSize: 14, lineHeight: 20, fontWeight: "700" },
    compactTextSelected: { color: theme.primaryText },
    dot: { color: theme.muted, fontSize: 14, lineHeight: 20, fontWeight: "700" },
    error: { color: theme.danger, fontSize: 14, lineHeight: 20 },
  });
}
