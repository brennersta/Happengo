import { createElement } from "react";
import Head from "expo-router/head";
import { useRouter } from "expo-router";
import { Linking, Platform, Pressable, ScrollView, Text, View } from "react-native";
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
  const body = { color: theme.ink, fontSize: 16 } as const;
  const heading = { color: theme.ink, fontSize: 20, fontWeight: "700" } as const;
  return <MapPopup dialog="detail" reserveTabSpace={false}>
    {Platform.OS === "web" && <Head><title>{t("contact.title")}</title>
      <meta name="description" content={t("contact.description")} /></Head>}
    <ScrollView contentContainerStyle={{ padding: 20, gap: 20, width: "100%", maxWidth: 720, alignSelf: "center" }}>
      <Text accessibilityRole="header" style={{ ...heading, fontSize: 24 }}>{t("contact.title")}</Text>
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={heading}>{t("contact.general")}</Text>
        <Text style={body}>{t("contact.description")}</Text>
        <Text selectable style={body}>{CONTACT_EMAIL}</Text>
        <MailLink label={t("contact.email")} />
      </View>
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={heading}>{t("contact.verification")}</Text>
        <Text style={body}>{t("contact.verificationHelp")}</Text>
        <Pressable accessibilityRole="link" style={{ minHeight: 44, justifyContent: "center" }}
          onPress={() => router.push("/profile")}><Text style={{ ...body, color: theme.primaryText }}>{t("tabs.profile")}</Text></Pressable>
        <MailLink label={t("contact.verificationEmail")} subject="Verification" />
      </View>
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={heading}>{t("contact.partnerships")}</Text>
        <Text style={body}>{t("contact.partnershipsHelp")}</Text>
        <MailLink label={t("contact.email")} subject="Partnerships and sponsors" />
      </View>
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
