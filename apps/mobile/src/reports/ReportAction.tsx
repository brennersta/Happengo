import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { InlineSignIn } from "@/auth/InlineSignIn";
import { fetchClient } from "@/api/client";
import { useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { REPORT_REASONS, type ReportReason } from "./reasons";

export function ReportAction({ targetType, targetId, signedIn, hideWhenSignedOut, shareToken }: { targetType: "event" | "incident"; targetId: string; signedIn: boolean; hideWhenSignedOut?: boolean; shareToken?: string }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const mutation = useMutation({
    mutationFn: async (reason: ReportReason) => {
      const { data, error } = await fetchClient.POST("/v1/reports", { body: { targetType, targetId, reason, shareToken } });
      if (error || !data) throw new Error("report-failed");
      return data;
    },
    onSuccess: async () => {
      setOpen(false);
      setSubmitted(true);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["moderation-queue"] }),
        queryClient.invalidateQueries({ queryKey: ["moderation-summary"] }),
      ]);
    },
  });
  if (!signedIn) return hideWhenSignedOut ? null : <InlineSignIn message={t("reports.signIn")} queryKeys={[[targetType, targetId]]} />;
  return <View style={styles.root}>
    {submitted ? <Text accessibilityRole="text" style={styles.success}>{t("reports.submitted")}</Text> : <>
      <Pressable accessibilityRole="button" onPress={() => setOpen((value) => !value)} style={styles.reportButton}><Text style={styles.reportText}>{t("reports.report")}</Text></Pressable>
      {open ? <View style={styles.reasonList}>
        {REPORT_REASONS.map((reason) => <Pressable accessibilityRole="button" disabled={mutation.isPending} key={reason} onPress={() => mutation.mutate(reason)} style={styles.reason}><Text style={styles.reasonText}>{t(`reports.reasons.${reason}`)}</Text></Pressable>)}
        {mutation.isError ? <Text accessibilityRole="alert" style={styles.error}>{t("reports.error")}</Text> : null}
      </View> : null}
    </>}
  </View>;
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    root: { gap: 8 },
    reportButton: { alignSelf: "flex-start", paddingVertical: 9, paddingHorizontal: 12 },
    reportText: { color: theme.muted, fontWeight: "700" },
    reasonList: { gap: 6 },
    reason: { minHeight: 40, justifyContent: "center", borderRadius: 9, backgroundColor: theme.surfaceMuted, paddingHorizontal: 12 },
    reasonText: { color: theme.ink },
    error: { color: theme.danger },
    success: { color: theme.success, fontWeight: "700", padding: 10 },
  });
}
