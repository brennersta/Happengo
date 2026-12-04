import { createElement } from "react";
import Head from "expo-router/head";
import { useRouter } from "expo-router";
import { Linking, Platform, Pressable, ScrollView, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { CONTACT_EMAIL, contactMailto } from "@/contact/contact";
import { MapPopup } from "@/navigation/MapPopup";
import { useScreenActive } from "@/navigation/useScreenActive";
import { useTheme } from "@/theme/ThemeProvider";

export default function ContactScreen() {
  const active = useScreenActive((path) => path === "/contact");
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useTheme();
  if (!active) return null;
  return <MapPopup dialog="detail" reserveTabSpace={false} fitContent>
    {Platform.OS === "web" && <Head><title>{t("contact.title")}</title>
      <meta name="description" content={t("contact.description")} /></Head>}
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 16, width: "100%", maxWidth: 720, alignSelf: "center" }}>
      <Text accessibilityRole="header" style={{ color: theme.ink, fontSize: 24, fontWeight: "700", marginBottom: 8 }}>
        {t("contact.title")}
      </Text>
      <MailLink label={CONTACT_EMAIL} />
      <Pressable accessibilityRole="link" style={{ minHeight: 44, justifyContent: "center" }}
        onPress={() => router.push("/profile")}>
        <Text style={{ color: theme.primaryText, fontSize: 16 }}>{t("contact.requestVerification")}</Text>
      </Pressable>
      <MailLink label={t("contact.verificationEmail")} subject="Verification" />
      <MailLink label={t("contact.partnerships")} subject="Partnerships and sponsors" />
    </ScrollView>
  </MapPopup>;
}

function MailLink({ label, subject }: { label: string; subject?: string }) {
  const theme = useTheme();
  const href = contactMailto(subject);
  if (Platform.OS === "web") {
    return createElement("a", { href, style: { display: "flex", alignItems: "center",
      minHeight: 44, color: theme.primaryText, fontSize: 16 } }, label);
  }
  return <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(href)}
    style={{ minHeight: 44, justifyContent: "center" }}>
    <Text style={{ color: theme.primaryText, fontSize: 16 }}>{label}</Text>
  </Pressable>;
}
