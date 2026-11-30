import { useEffect, useSyncExternalStore } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Wordmark } from "@/brand/Wordmark";
import { useTheme, useThemedStyles, wordmarkVariant } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { SignInButton } from "./SignInButton";
import { signInPrompt } from "./signInPrompt";

const close = () => signInPrompt.setOpen(false);

export function SessionSignInDialog() {
  const open = useSyncExternalStore(signInPrompt.subscribe, signInPrompt.getSnapshot, () => false);
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  useEffect(() => {
    if (!open) return;
    queryClient.setQueryData(["profile-session"], false);
    queryClient.removeQueries({ queryKey: ["my-profile"] });
  }, [open, queryClient]);

  if (!open) return null;
  return (
    <Modal transparent visible onRequestClose={close}>
      <View style={styles.backdrop}>
        <View accessibilityViewIsModal style={styles.card}>
          <Wordmark variant={wordmarkVariant(theme)} />
          <Text accessibilityRole="header" style={styles.heading}>{t("auth.sessionSignIn")}</Text>
          <SignInButton onSignedIn={() => {
            close();
            void queryClient.invalidateQueries();
          }} />
          <Pressable accessibilityRole="button" onPress={close}>
            <Text style={styles.dismiss}>{t("createEvent.cancel")}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    backdrop: { flex: 1, justifyContent: "center", alignItems: "center", padding: 20, backgroundColor: theme.scrim },
    card: { width: "100%", maxWidth: 460, padding: 20, gap: 12, borderRadius: 18, backgroundColor: theme.surface, ...theme.shadow },
    heading: { color: theme.ink, fontSize: 20, fontWeight: "700" },
    dismiss: { padding: 8, color: theme.primaryText, textAlign: "center", fontWeight: "700" },
  });
}
