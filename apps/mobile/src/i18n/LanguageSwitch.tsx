import { useState, type ComponentProps, type ReactNode } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { locales, resolveLocale, saveLocale, type AppLocale } from "./index";

export function LanguageSwitch({ heading }: { heading: ReactNode }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const locale = resolveLocale(i18n.resolvedLanguage ?? i18n.language);
  const label = t("profile.language");

  async function select(next: AppLocale) {
    setError(false);
    if (next === locale) {
      setExpanded(false);
      return;
    }
    setSaving(true);
    try {
      await saveLocale(next);
      await i18n.changeLanguage(next);
      setExpanded(false);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  const web = Platform.OS === "web";
  const options = (
    <View accessibilityLabel={label} accessibilityRole="radiogroup" style={[styles.options, web && styles.anchored]}>
      {locales.map((item) => (
        <Pressable
          key={item}
          accessibilityRole="radio"
          accessibilityState={{ checked: locale === item, disabled: saving }}
          disabled={saving}
          onPress={() => void select(item)}
          style={[styles.option, locale === item && styles.selected]}
        >
          <Text style={[styles.name, locale === item && styles.selectedName]}>{t(`profile.languages.${item}`)}</Text>
          {locale === item ? <Ionicons accessibilityElementsHidden importantForAccessibility="no" name="checkmark" size={18} color={theme.primaryText} /> : null}
        </Pressable>
      ))}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{t("profile.languageError")}</Text> : null}
    </View>
  );

  return (
    <View style={[styles.block, expanded && web && styles.raised]} {...(web && expanded ? {
      onKeyDown: (event: Parameters<NonNullable<ComponentProps<typeof View>["onKeyDown"]>>[0]) => {
        if (event.nativeEvent.key !== "Escape") return;
        event.stopPropagation();
        setExpanded(false);
      },
    } : {})}>
      <View style={styles.header}>
        {heading}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${t(`profile.languages.${locale}`)}`}
          accessibilityState={{ expanded, disabled: saving }}
          disabled={saving}
          onPress={() => setExpanded(!expanded)}
          style={styles.trigger}
        >
          <Ionicons accessibilityElementsHidden importantForAccessibility="no" name="globe-outline" size={18} color={theme.ink} />
          <Text style={styles.code}>{t(`profile.languageShort.${locale}`)}</Text>
          <Ionicons accessibilityElementsHidden importantForAccessibility="no" name={expanded ? "chevron-up" : "chevron-down"} size={14} color={theme.muted} />
        </Pressable>
      </View>
      {expanded && (web ? options : (
        <Modal transparent visible onRequestClose={() => setExpanded(false)}>
          <View style={styles.modal}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("popup.close")}
              style={StyleSheet.absoluteFill}
              onPress={() => setExpanded(false)}
            />
            {options}
          </View>
        </Modal>
      ))}
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    block: { position: "relative" },
    raised: { zIndex: 1 },
    anchored: { position: "absolute", right: 0, top: "100%", marginTop: 6 },
    modal: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: theme.scrim, padding: 16 },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    trigger: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, borderRadius: 22, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface },
    code: { color: theme.ink, fontSize: 14, fontWeight: "700" },
    options: { width: 200, maxWidth: "100%", padding: 4, borderRadius: 12, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface },
    option: { minHeight: 44, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, paddingHorizontal: 10, borderRadius: 8 },
    selected: { backgroundColor: theme.primarySubtle },
    name: { color: theme.ink, fontSize: 14, fontWeight: "600", flexShrink: 1 },
    selectedName: { color: theme.primaryText },
    error: { color: theme.danger, fontSize: 14, lineHeight: 20, padding: 8 },
  });
}
