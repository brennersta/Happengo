import { useState } from "react";
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { auth } from "@/auth";
import { SignInButton } from "@/auth/SignInButton";
import { Wordmark } from "@/brand/Wordmark";
import { useTheme, useThemedStyles, wordmarkVariant } from "@/theme/ThemeProvider";
import { focusRing, type Palette } from "@/theme/theme";
import i18n, { locales, resolveLocale, saveLocale, type AppLocale } from "@/i18n";
import { fetchClient } from "@/api/client";

interface ProfileData { id: string; displayName: string | null; shareAttendanceWithFriends: boolean; isModerator: boolean }

export default function ProfileScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [nameFocused, setNameFocused] = useState(false);
  const queryClient = useQueryClient();
  const router = useRouter();
  const session = useQuery({
    queryKey: ["profile-session"],
    queryFn: async () => Boolean(await auth.getAccessToken()),
    staleTime: Infinity,
  });
  const profile = useQuery({
    queryKey: ["my-profile"],
    queryFn: async () => {
      const response = await fetchClient.GET("/v1/me");
      if (!response.data) throw new Error("profile-load");
      return response.data as ProfileData;
    },
    enabled: session.data === true,
  });
  const [draft, setDraft] = useState<{ id: string; value: string } | null>(null);
  const [languageError, setLanguageError] = useState(false);
  const displayName = profile.data
    ? (draft?.id === profile.data.id ? draft.value : profile.data.displayName ?? "")
    : "";
  const saveName = useMutation({
    mutationFn: async (value: string) => {
      const response = await fetchClient.PUT("/v1/me/display-name", { body: { displayName: value.trim() } });
      if (!response.data) throw new Error("profile-save");
      return response.data as ProfileData;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(["my-profile"], updated);
      setDraft(null);
    },
  });
  const updateAttendanceSharing = useMutation({
    mutationFn: async (shareAttendanceWithFriends: boolean) => {
      const response = await fetchClient.PUT("/v1/me/attendance-sharing", {
        body: { shareAttendanceWithFriends },
      });
      if (!response.data) throw new Error("attendance-sharing-save");
      return response.data as ProfileData;
    },
    onSuccess: (updated) => queryClient.setQueryData(["my-profile"], updated),
  });

  async function onSignedIn() {
    await queryClient.invalidateQueries({ queryKey: ["profile-session"] });
  }

  async function signOut() {
    await auth.signOut();
    queryClient.setQueryData(["profile-session"], false);
    queryClient.removeQueries({ queryKey: ["my-profile"] });
  }

  async function selectLocale(locale: AppLocale) {
    setLanguageError(false);
    try {
      await saveLocale(locale);
      await i18n.changeLanguage(locale);
    } catch {
      setLanguageError(true);
    }
  }

  const locale = resolveLocale(i18n.resolvedLanguage ?? i18n.language);
  const nameValid = displayName.trim().length > 0 && displayName.trim().length <= 40;
  const nameChanged = Boolean(profile.data && displayName.trim() !== (profile.data.displayName ?? ""));

  return (
    <View style={[styles.screen, session.data !== true && styles.brandScreen]}>
      <View style={styles.card}>
        <Text style={styles.title}>{t("tabs.profile")}</Text>
        {session.isPending ? null : session.data ? (
          <>
            {profile.isPending ? <Text style={styles.body}>{t("profile.loading")}</Text> : profile.isError ? (
              <Text accessibilityRole="alert" style={styles.error}>{t("profile.loadError")}</Text>
            ) : profile.data ? (
              <>
                <Text style={styles.label}>{t("profile.displayName")}</Text>
                <TextInput
                  accessibilityLabel={t("profile.displayName")}
                  maxLength={40}
                  onChangeText={(value) => setDraft({ id: profile.data!.id, value })}
                  placeholder={t("profile.namePlaceholder")}
                  onBlur={() => setNameFocused(false)}
                  onFocus={() => setNameFocused(true)}
                  placeholderTextColor={theme.muted}
                  selectionColor={theme.primary}
                  style={[styles.input, nameFocused && focusRing(theme.focus)]}
                  value={displayName}
                />
                {saveName.isError ? <Text accessibilityRole="alert" style={styles.error}>{t("profile.saveError")}</Text> : null}
                <Pressable
                  accessibilityRole="button"
                  disabled={!nameValid || !nameChanged || saveName.isPending}
                  onPress={() => saveName.mutate(displayName)}
                  style={[styles.actionButton, (!nameValid || !nameChanged || saveName.isPending) && styles.disabled]}
                >
                  <Text style={styles.actionText}>{saveName.isPending ? t("profile.saving") : t("profile.save")}</Text>
                </Pressable>
                <View style={styles.sharingRow}>
                  <View style={styles.sharingCopy}>
                    <Text style={styles.label}>{t("profile.shareAttendance")}</Text>
                    <Text style={styles.body}>{t("profile.shareAttendanceHelp")}</Text>
                  </View>
                  <Switch
                    accessibilityLabel={t("profile.shareAttendance")}
                    disabled={updateAttendanceSharing.isPending}
                    onValueChange={(value) => updateAttendanceSharing.mutate(value)}
                    value={profile.data.shareAttendanceWithFriends}
                  />
                </View>
                {updateAttendanceSharing.isError ? (
                  <Text accessibilityRole="alert" style={styles.error}>{t("profile.shareAttendanceError")}</Text>
                ) : null}
                {profile.data.isModerator ? <Pressable accessibilityRole="button" onPress={() => router.push("/moderation" as never)} style={styles.actionButton}><Text style={styles.actionText}>{t("moderation.title")}</Text></Pressable> : null}
              </>
            ) : null}
            <Text style={styles.label}>{t("profile.language")}</Text>
            <View style={styles.localeRow}>
              {locales.map((item) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: locale === item }}
                  key={item}
                  onPress={() => void selectLocale(item)}
                  style={[styles.localeButton, locale === item && styles.localeSelected]}
                >
                  <Text style={[styles.localeText, locale === item && styles.localeTextSelected]}>{t(`profile.languages.${item}`)}</Text>
                </Pressable>
              ))}
            </View>
            {languageError ? <Text accessibilityRole="alert" style={styles.error}>{t("profile.languageError")}</Text> : null}
            <Pressable accessibilityRole="button" onPress={() => void signOut()} style={styles.signOutButton}>
              <Text style={styles.signOutText}>{t("auth.signOut")}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Wordmark variant={wordmarkVariant(theme)} />
            <Text style={styles.body}>{t("auth.intro")}</Text>
            <SignInButton onSignedIn={() => void onSignedIn()} />
          </>
        )}
      </View>
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    screen: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: theme.page },
    brandScreen: { backgroundColor: theme.navy },
    card: { width: "100%", maxWidth: 460, gap: 10, borderRadius: 18, backgroundColor: theme.surface, padding: 22, ...theme.shadow },
    title: { color: theme.ink, fontSize: 23, fontWeight: "700" },
    body: { color: theme.muted, fontSize: 15, lineHeight: 22 },
    label: { color: theme.ink, fontSize: 14, fontWeight: "600", marginTop: 8 },
    input: { minHeight: 46, borderWidth: 1, borderColor: theme.line, borderRadius: 10, paddingHorizontal: 12, color: theme.ink, backgroundColor: theme.surface, fontSize: 15 },
    actionButton: { minHeight: 44, justifyContent: "center", alignItems: "center", borderRadius: 10, backgroundColor: theme.primary },
    actionText: { color: theme.onPrimary, fontWeight: "700" },
    disabled: { opacity: 0.45 },
    localeRow: { flexDirection: "row", gap: 10 },
    sharingRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 4 },
    sharingCopy: { flex: 1, gap: 2 },
    localeButton: { flex: 1, minHeight: 44, justifyContent: "center", alignItems: "center", borderRadius: 10, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface },
    localeSelected: { borderColor: theme.primary, backgroundColor: theme.primarySubtle },
    localeText: { color: theme.muted, fontWeight: "600" },
    localeTextSelected: { color: theme.primaryText },
    error: { color: theme.danger, fontSize: 13, lineHeight: 18 },
    signOutButton: { minHeight: 44, justifyContent: "center", alignItems: "center", borderRadius: 10, backgroundColor: theme.primarySubtle, marginTop: 6 },
    signOutText: { color: theme.primaryText, fontWeight: "700" },
  });
}
