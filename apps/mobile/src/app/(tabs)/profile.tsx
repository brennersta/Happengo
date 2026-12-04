import { ProfileEditor } from "@/profiles/ProfileEditor";
import { SuspendedBanner } from "@/auth/SuspendedBanner";
import { moderationSummaryQuery } from "@/reports/moderationSummaryQuery";
import { problemCode, problemMessageKey } from "@/api/problemCopy";
import { GradientButton } from "@/theme/ui";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useScreenActive } from "@/navigation/useScreenActive";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { auth } from "@/auth";
import { useSignedIn } from "@/auth/useSignedIn";
import { myProfileQuery } from "@/auth/myProfileQuery";
import { validReturnTo } from "@/auth/returnTo";
import { SignInButton } from "@/auth/SignInButton";
import { Wordmark } from "@/brand/Wordmark";
import { LanguageSwitch } from "@/i18n/LanguageSwitch";
import { MapPopup } from "@/navigation/MapPopup";
import { useTheme, useThemedStyles, wordmarkVariant } from "@/theme/ThemeProvider";
import { useFocusVisible } from "@/theme/useFocusVisible";
import { focusRing, typography, type Palette } from "@/theme/theme";
import { fetchClient } from "@/api/client";
import { clearTourSeen } from "@/tour/tourPersistence";
import { tourSession } from "@/tour/tourSession";
import { tourStore } from "@/tour/tourStore";

interface ProfileData { id: string; displayName: string | null; shareAttendanceWithFriends: boolean; isModerator: boolean; isImportAdmin?: boolean }

export default function ProfileScreen() {
  const { t } = useTranslation();
  const active = useScreenActive((path) => path === "/profile");
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const nameFocus = useFocusVisible();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const session = useSignedIn();
  const profile = useQuery({
    ...myProfileQuery,
    enabled: session.data === true,
  });
  const [draft, setDraft] = useState<{ id: string; value: string } | null>(null);
  const displayName = profile.data
    ? (draft?.id === profile.data.id ? draft.value : profile.data.displayName ?? "")
    : "";
  const saveName = useMutation({
    mutationFn: async (value: string) => {
      const response = await fetchClient.PUT("/v1/me/display-name", { body: { displayName: value.trim() } });
      if (!response.data) throw new Error(problemCode(response.error, "profile-save"));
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
    if (validReturnTo(returnTo)) router.replace(returnTo as Parameters<typeof router.replace>[0]);
  }

  async function signOut() {
    await auth.signOut();
    queryClient.setQueryData(["profile-session"], false);
    queryClient.removeQueries({ queryKey: ["my-profile"] });
  }

  const nameValid = displayName.trim().length > 0 && displayName.trim().length <= 40;
  const nameChanged = Boolean(profile.data && displayName.trim() !== (profile.data.displayName ?? ""));

  const summary = useQuery({
    ...moderationSummaryQuery,
    enabled: active && profile.data?.isModerator === true,
    refetchInterval: active ? 60_000 : false,
  });
  const priority = summary.data?.priorityItems ?? 0;
  const pendingVerification = summary.data?.pendingVerificationRequests ?? 0;

  if (!active) return null;
  return (
    <MapPopup dialog="detail">
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.title}>{t("tabs.profile")}</Text>
        {session.isPending ? null : session.data ? (
          <>
            {profile.isPending ? <Text style={styles.body}>{t("profile.loading")}</Text> : profile.isError ? (
              <Text accessibilityRole="alert" style={styles.error}>{t("profile.loadError")}</Text>
            ) : profile.data ? (
              <>
                <ProfileEditor key={profile.data.id} profile={profile.data} />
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
                {saveName.isError ? <Text accessibilityRole="alert" style={styles.error}>{t(problemMessageKey(saveName.error.message, "profile.saveError"))}</Text> : null}
                <GradientButton label={t(saveName.isPending ? "profile.saving" : "profile.save")}
                  disabled={!nameValid || !nameChanged || saveName.isPending}
                  onPress={() => saveName.mutate(displayName)} />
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
                <SuspendedBanner suspension={profile.data.isSuspended ? { until: profile.data.suspendedUntil } : null} />
                {profile.data.isModerator ? <Pressable accessibilityRole="button" accessibilityLabel={priority ? t("moderation.priorityLabel", { count: priority }) : t("moderation.title")}
                  accessibilityHint={t("verificationRequests.count", { count: pendingVerification })}
                  onPress={() => router.push("/moderation" as never)} style={styles.actionButton}>
                  <Text style={styles.actionText}>{t("moderation.title")}</Text>
                  <Text style={styles.actionText}>{t("verificationRequests.count", { count: pendingVerification })}</Text>
                  {priority > 0 ? <Text style={styles.badge}>{priority > 9 ? "9+" : priority}</Text> : null}
                </Pressable> : null}
                {profile.data.isImportAdmin ? <GradientButton label={t("eventImport.title")} onPress={() => router.push("/event-imports" as never)} /> : null}
                {profile.data.isModerator ? <GradientButton label={t("adminStats.title")} onPress={() => router.push("/admin-stats" as never)} /> : null}
              </>
            ) : null}
            <LanguageSwitch />
            <GradientButton variant="tonal" label={t("auth.signOut")} onPress={() => void signOut()} />
          </>
        ) : (
          <>
            <Wordmark variant={wordmarkVariant(theme)} />
            <Text style={styles.body}>{t("auth.intro")}</Text>
            <SignInButton onSignedIn={() => void onSignedIn()} />
            <LanguageSwitch />
          </>
        )}
        <Pressable accessibilityRole="link" onPress={() => router.push("/contact" as never)}
          style={{ minHeight: 44, justifyContent: "center" }}>
          <Text style={{ color: theme.primaryText, fontSize: 16 }}>{t("contact.link")}</Text>
        </Pressable>
        <ReplayTourRow />
      </ScrollView>
    </MapPopup>
  );
}

function ReplayTourRow() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <GradientButton variant="ghost" tall label={t("tour.replay")}
      onPress={() => {
        void clearTourSeen(tourStore()).catch(() => {}).finally(() => {
          tourSession.requestReplay();
          router.navigate("/" as never);
        });
      }}
    />
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    content: { padding: 22, paddingTop: 4, gap: 10 },
    title: { color: theme.ink, ...typography.heading },
    body: { color: theme.muted, fontSize: 15, lineHeight: 22 },
    label: { color: theme.ink, fontSize: 14, fontWeight: "600", marginTop: 8 },
    input: { minHeight: 46, borderWidth: 1, borderColor: theme.line, borderRadius: 10, paddingHorizontal: 12, color: theme.ink, backgroundColor: theme.surface, fontSize: 16 },
    actionButton: { flexDirection: "row", gap: 8, minHeight: 44, justifyContent: "center", alignItems: "center", borderRadius: 10, backgroundColor: theme.primary },
    badge: { color: theme.ink, backgroundColor: theme.surface, borderRadius: 12, paddingHorizontal: 7, fontSize: 14, fontWeight: "700" },
    actionText: { color: theme.onPrimary, fontWeight: "700" },
    sharingRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 4 },
    sharingCopy: { flex: 1, gap: 2 },
    error: { color: theme.danger, fontSize: 14, lineHeight: 20 },
  });
}
