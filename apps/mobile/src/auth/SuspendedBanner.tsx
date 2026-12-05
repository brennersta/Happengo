import { useQuery } from "@tanstack/react-query";
import { Text, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import { useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { myProfileQuery } from "./myProfileQuery";
import { useSignedIn } from "./useSignedIn";

export function useSuspension() {
  const signedIn = useSignedIn().data === true;
  const profile = useQuery({ ...myProfileQuery, enabled: signedIn });
  return signedIn && profile.data?.isSuspended ? { until: profile.data.suspendedUntil } : null;
}

export function SuspendedBanner({ suspension }: { suspension: { until: string | null } | null }) {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(createStyles);
  if (!suspension) return null;
  const date = suspension.until
    ? new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short", hourCycle: "h23", timeZone: "Europe/Tallinn" }).format(new Date(suspension.until))
    : null;
  return <Text accessibilityRole="alert" style={styles.banner}>
    {date ? t("suspension.until", { date }) : t("suspension.indefinite")}
  </Text>;
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    banner: { color: theme.danger, backgroundColor: theme.dangerSubtle, fontSize: 14, lineHeight: 20, padding: 12, borderRadius: 10 },
  });
}
