import { problemCode, problemMessageKey } from "@/api/problemCopy";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { InlineSignIn } from "@/auth/InlineSignIn";
import { fetchClient } from "@/api/client";
import { useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { REPORT_REASONS, type ReportReason } from "./reasons";

type ReportTarget = "event" | "incident" | "comment" | "photo" | "user";

export function ReportAction({ targetType, targetId, signedIn, hideWhenSignedOut, shareToken, contextEventId, isOwn, label, variant = "button" }: {
  targetType: ReportTarget;
  targetId: string;
  signedIn: boolean;
  hideWhenSignedOut?: boolean;
  shareToken?: string;
  contextEventId?: string;
  isOwn?: boolean;
  label?: string;
  variant?: "button" | "link";
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [receipt, setReceipt] = useState<"submitted" | "duplicate">();
  const mutation = useMutation({
    mutationFn: async (reason: ReportReason) => {
      const { data, error, response } = await fetchClient.POST("/v1/reports", { body: { targetType, targetId, reason, shareToken, contextEventId } });
      if (error || !data) {
        throw new Error(response.status === 409 ? "duplicate" : problemCode(error, "error"));
      }
      return data;
    },
    onError: (error) => {
      if (error.message === "duplicate") {
        setOpen(false);
        setReceipt("duplicate");
      }
    },
    onSuccess: async () => {
      setOpen(false);
      setReceipt("submitted");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["moderation-queue"] }),
        queryClient.invalidateQueries({ queryKey: ["moderation-summary"] }),
      ]);
    },
  });
  if (isOwn) return null;
  if (!signedIn) return hideWhenSignedOut || variant === "link" ? null : <InlineSignIn message={t("reports.signIn")} queryKeys={[[targetType, targetId]]} />;
  return <View style={styles.root}>
    {receipt ? <Text accessibilityRole={receipt === "submitted" ? "text" : "alert"} style={receipt === "submitted" ? styles.success : styles.error}>{t(`reports.${receipt}`)}</Text> : <>
      <Pressable accessibilityRole="button" onPress={() => setOpen((value) => !value)} style={variant === "link" ? styles.link : styles.reportButton}><Text style={styles.reportText}>{label ?? t(targetType === "user" ? "reports.reportUser" : targetType === "photo" ? "reports.reportPhoto" : "reports.report")}</Text></Pressable>
      {open ? <View style={styles.reasonList}>
        {REPORT_REASONS.map((reason) => <Pressable accessibilityRole="button" disabled={mutation.isPending} key={reason} onPress={() => mutation.mutate(reason)} style={styles.reason}><Text style={styles.reasonText}>{t(`reports.reasons.${reason}`)}</Text></Pressable>)}
        {mutation.isError ? <Text accessibilityRole="alert" style={styles.error}>{t(problemMessageKey(mutation.error.message, "reports.error"))}</Text> : null}
      </View> : null}
    </>}
  </View>;
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    root: { gap: 8 },
    link: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center" },
    reportButton: { alignSelf: "flex-start", paddingVertical: 9, paddingHorizontal: 12 },
    reportText: { color: theme.muted, fontWeight: "700" },
    reasonList: { gap: 6 },
    reason: { minHeight: 40, justifyContent: "center", borderRadius: 9, backgroundColor: theme.surfaceMuted, paddingHorizontal: 12 },
    reasonText: { color: theme.ink },
    error: { color: theme.danger },
    success: { color: theme.success, fontWeight: "700", padding: 10 },
  });
}
