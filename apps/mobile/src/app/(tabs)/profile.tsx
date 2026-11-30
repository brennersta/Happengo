import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useScreenActive } from "@/navigation/useScreenActive";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { auth } from "@/auth";
import { SignInButton } from "@/auth/SignInButton";
import { Wordmark } from "@/brand/Wordmark";
import { LanguageSwitch } from "@/i18n/LanguageSwitch";
import { MapPopup } from "@/navigation/MapPopup";
import { useTheme, useThemedStyles, wordmarkVariant } from "@/theme/ThemeProvider";
import { useFocusVisible } from "@/theme/useFocusVisible";
import { focusRing, type Palette } from "@/theme/theme";
import { fetchClient } from "@/api/client";
import { clearTourSeen } from "@/tour/tourPersistence";
import { tourSession } from "@/tour/tourSession";
import { tourStore } from "@/tour/tourStore";

interface ProfileData { id: string; displayName: string | null; shareAttendanceWithFriends: boolean; isModerator: boolean }

export default function ProfileScreen() {
  const { t } = useTranslation();
  const active = useScreenActive((path) => path === "/profile");
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const nameFocus = useFocusVisible();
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

  const nameValid = displayName.trim().length > 0 && displayName.trim().length <= 40;
  const nameChanged = Boolean(profile.data && displayName.trim() !== (profile.data.displayName ?? ""));

  if (!active) return null;
  return (
    <MapPopup>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.title}>{t("tabs.profile")}</Text>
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
                  onBlur={nameFocus.onBlur}
                  onFocus={nameFocus.onFocus}
                  placeholderTextColor={theme.muted}
                  selectionColor={theme.primary}
                  style={[styles.input, nameFocus.focusVisible && focusRing(theme.focus)]}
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
            <LanguageSwitch />
            <Pressable accessibilityRole="button" onPress={() => void signOut()} style={styles.signOutButton}>
              <Text style={styles.signOutText}>{t("auth.signOut")}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Wordmark variant={wordmarkVariant(theme)} />
            <Text style={styles.body}>{t("auth.intro")}</Text>
            <SignInButton onSignedIn={() => void onSignedIn()} />
            <LanguageSwitch />
          </>
        )}
        <ReplayTourRow />
      </ScrollView>
    </MapPopup>
  );
}

function ReplayTourRow() {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("tour.replay")}
      onPress={() => {
        void clearTourSeen(tourStore()).catch(() => {}).finally(() => {
          tourSession.requestReplay();
          router.navigate("/" as never);
        });
      }}
      style={styles.replayRow}
    >
      <Text style={styles.replayText}>{t("tour.replay")}</Text>
    </Pressable>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    content: { padding: 22, paddingTop: 4, gap: 10 },
    title: { color: theme.ink, fontSize: 23, fontWeight: "700" },
    body: { color: theme.muted, fontSize: 15, lineHeight: 22 },
    label: { color: theme.ink, fontSize: 14, fontWeight: "600", marginTop: 8 },
    input: { minHeight: 46, borderWidth: 1, borderColor: theme.line, borderRadius: 10, paddingHorizontal: 12, color: theme.ink, backgroundColor: theme.surface, fontSize: 16 },
    actionButton: { minHeight: 44, justifyContent: "center", alignItems: "center", borderRadius: 10, backgroundColor: theme.primary },
    actionText: { color: theme.onPrimary, fontWeight: "700" },
    disabled: { opacity: 0.45 },
    sharingRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 4 },
    sharingCopy: { flex: 1, gap: 2 },
    error: { color: theme.danger, fontSize: 13, lineHeight: 18 },
    signOutButton: { minHeight: 44, justifyContent: "center", alignItems: "center", borderRadius: 10, backgroundColor: theme.primarySubtle, marginTop: 6 },
    signOutText: { color: theme.primaryText, fontWeight: "700" },
    replayRow: { minHeight: 52, justifyContent: "center", borderRadius: 12, borderWidth: 2, borderColor: theme.ink, paddingHorizontal: 14, marginTop: 8 },
    replayText: { color: theme.ink, fontSize: 18, fontWeight: "800" },
  });
}
