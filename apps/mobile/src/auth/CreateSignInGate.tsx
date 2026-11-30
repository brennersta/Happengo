import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { mocksEnabled } from "@/mocks/config";
import { Wordmark } from "@/brand/Wordmark";
import { useTheme, useThemedStyles, wordmarkVariant } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { auth } from "./auth0";
import { usePopupSheet } from "@/navigation/MapPopup";
import { SignInButton } from "./SignInButton";

export function CreateSignInGate({ message, children }: { message: string; children: ReactNode }) {
  const demo = mocksEnabled();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const router = useRouter();
  const { t } = useTranslation();
  const sheet = usePopupSheet();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  useEffect(() => {
    if (demo) return;
    let active = true;
    void auth.getAccessToken().catch(() => null).then((token) => {
      if (active) setSignedIn(Boolean(token));
    });
    return () => { active = false; };
  }, [demo]);

  if (demo || signedIn) return children;
  return (
    <View style={styles.screen}>
      {signedIn === null ? <ActivityIndicator /> : (
        <View style={styles.card}>
          {sheet ? null : (
            <Pressable accessibilityRole="button" onPress={() => router.back()}>
              <Text style={styles.back}>‹ {t("eventDetail.back")}</Text>
            </Pressable>
          )}
          <Wordmark variant={wordmarkVariant(theme)} />
          <Text accessibilityRole="header" style={styles.heading}>{message}</Text>
          <SignInButton onSignedIn={() => setSignedIn(true)} />
        </View>
      )}
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    screen: { flex: 1, justifyContent: "center", alignItems: "center", padding: 20, backgroundColor: "transparent" },
    card: { width: "100%", maxWidth: 460, padding: 20, gap: 12, borderRadius: 18, backgroundColor: theme.surface, ...theme.shadow },
    heading: { color: theme.ink, fontSize: 20, fontWeight: "700" },
    back: { color: theme.primaryText, fontWeight: "700" },
  });
}
