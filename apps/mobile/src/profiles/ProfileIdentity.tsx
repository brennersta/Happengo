import { useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Image, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/theme/ThemeProvider";

export function initials(name?: string | null) {
  return (name?.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join("") ?? "").toUpperCase();
}

export function ProfileAvatar({ name, url, size = 32 }: { name?: string | null; url?: string | null; size?: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const label = t("publicProfile.photoAlt", { name: name ?? t("comments.guest") });
  const letters = initials(name);
  const [failedUrl, setFailedUrl] = useState<string>();
  if (url && failedUrl !== url) return <Image source={{ uri: url }} accessibilityLabel={label}
    onError={() => setFailedUrl(url)} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  return <View accessibilityLabel={label} accessible style={{
    width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: theme.surfaceMuted,
  }}>
    {letters ? <Text style={{ color: theme.ink, fontSize: Math.max(14, size / 3), fontWeight: "700" }}>{letters}</Text>
      : <Ionicons name="person-outline" size={size / 2} color={theme.ink} />}
  </View>;
}

export function VerificationBadge({ verification, iconOnly = false }: { verification?: { label: string } | null; iconOnly?: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  if (!verification) return null;
  return <View accessible accessibilityLabel={t("publicProfile.verified", { label: verification.label })}
    style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 }}>
    <Ionicons name="checkmark-circle" size={18} color={theme.primaryText} />
    {!iconOnly && <Text style={{ color: theme.primaryText, fontSize: 14, fontWeight: "700", flexShrink: 1 }}>{verification.label}</Text>}
  </View>;
}
