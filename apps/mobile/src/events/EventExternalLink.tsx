import { createElement } from "react";
import { Linking, Platform, Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/theme/ThemeProvider";
import { parseEventExternalUrl } from "./eventExternalUrl";

export function EventExternalLink({ externalUrl, label }: { externalUrl?: string | null; label?: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const url = externalUrl ? parseEventExternalUrl(externalUrl) : null;
  if (!url) return null;
  const linkLabel = label ?? t("eventDetail.externalUrl");
  const content = <>
    <Ionicons name="open-outline" size={18} color={theme.primaryText} />
    <Text style={{ color: theme.primaryText, fontSize: 16, fontWeight: "700" }}>{linkLabel}</Text>
  </>;
  const style = {
    flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44,
    paddingHorizontal: 12, borderRadius: 10, backgroundColor: theme.surfaceMuted,
  } as const;
  return <View style={{ alignSelf: "flex-start", gap: 4 }}>
    {Platform.OS === "web" ? createElement("a", {
      href: url.href, target: "_blank", rel: "noopener noreferrer",
      style: { ...style, display: "flex", textDecoration: "none" },
    }, content) : <Pressable accessibilityRole="link" style={style} onPress={() => void Linking.openURL(url.href)}>
      {content}
    </Pressable>}
    <Text style={{ color: theme.muted, fontSize: 14 }}>{url.hostname}</Text>
  </View>;
}
