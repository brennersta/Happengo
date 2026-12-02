import { moderationSummaryQuery } from "@/reports/moderationSummaryQuery";
import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useScreenActive } from "@/navigation/useScreenActive";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { myProfileQuery } from "@/auth/myProfileQuery";
import { fetchClient } from "@/api/client";
import { useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { MapPopup, usePopupSheet } from "@/navigation/MapPopup";
import { GradientButton } from "@/theme/ui";

type QueueStatus = "open" | "resolved";
type QueueFilter = "all" | "event" | "incident";

export default function ModerationScreen() {
  const active = useScreenActive((path) => path === "/moderation");
  const { t } = useTranslation();
  const sheet = usePopupSheet();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const queryClient = useQueryClient();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<QueueStatus>("open");
  const [type, setType] = useState<QueueFilter>("all");
  const profile = useQuery({ ...myProfileQuery, enabled: active });
  const isModerator = profile.data?.isModerator === true;
  const summary = useQuery({ ...moderationSummaryQuery, enabled: active && isModerator });
  const queue = useQuery({
    queryKey: ["moderation-queue", status, type],
    enabled: active && isModerator,
    queryFn: async () => {
      const { data } = await fetchClient.GET("/v1/moderation/queue", {
        params: { query: { status, type: type === "all" ? undefined : type } },
      });
      if (!data) throw new Error("queue-load");
      return data.items;
    },
  });
  const action = useMutation({
    mutationFn: async ({ id, target, kind, reason }: { id: string; target: "event" | "incident"; kind: "close" | "hide" | "dismiss"; reason: string }) => {
      const body = { reason };
      const result = kind === "dismiss"
        ? await fetchClient.POST("/v1/moderation/{target}/{id}/dismiss", {
          params: { path: { target: target === "event" ? "events" : "incidents", id } }, body,
        })
        : await fetchClient.POST(kind === "close" ? "/v1/moderation/incidents/{id}/close" : "/v1/moderation/events/{id}/hide",
          { params: { path: { id } }, body });
      if (!result.data) throw new Error("moderation-action");
    },
    onSuccess: async (_, action) => {
      await Promise.all(["moderation-queue", "moderation-summary", "my-profile", "admin-stats",
        "event", "discover-events", "my-events", "discover-incidents", "incident"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] })));
      setReasons((values) => {
        const updated = { ...values };
        delete updated[`${action.target}:${action.id}:${action.kind}`];
        return updated;
      });
    },
  });
  if (!active) return null;
  return <MapPopup reserveTabSpace={false}><KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}><ScrollView contentContainerStyle={styles.content} style={styles.screen}>
    {sheet ? null : <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={styles.back}>‹ {t("eventDetail.back")}</Text></Pressable>}
    <Text style={styles.title}>{t("moderation.title")}</Text>
    {isModerator ? <>
      {summary.data ? <Text style={styles.meta}>{t("moderation.summary", summary.data)}</Text> : null}
      <View style={styles.controls}>
        {(["open", "resolved"] as const).map((value) => <GradientButton key={value} label={t(`moderation.status.${value}`)} disabled={value === status} onPress={() => setStatus(value)} />)}
      </View>
      <View style={styles.controls}>
        {(["all", "event", "incident"] as const).map((value) => <GradientButton key={value} label={t(`moderation.filter.${value}`)} disabled={value === type} onPress={() => setType(value)} />)}
      </View>
    </> : null}
    {!isModerator ? <Text style={styles.meta}>{t("moderation.signIn")}</Text> : queue.isLoading ? <ActivityIndicator /> : queue.isError ? <Text accessibilityRole="alert" style={styles.error}>{t("moderation.error")}</Text>
      : queue.data?.length ? queue.data.map((item) => <View key={`${item.targetType}-${item.targetId}`} style={styles.card}>
        <View style={styles.heading}><Text style={styles.itemTitle}>{item.title ?? t(`incidents.categories.${item.category ?? "other"}`)}</Text>{item.priorityReview ? <Text style={styles.priority}>{t("moderation.priority")}</Text> : null}</View>
        <Text style={styles.meta}>{t(`discover.kind.${item.targetType === "event" ? "events" : "incidents"}`)} · {t("moderation.reportCount", { count: item.reportCount })}</Text>
        {item.description ? <Text style={styles.description}>{item.description}</Text> : null}
        {item.address ? <Text style={styles.meta}>{item.address}</Text> : null}
        <Text style={styles.meta}>{item.reasons.map((reason) => t(`reports.reasons.${reason}`)).join(" · ")}</Text>
        {item.hiddenSource === "auto_reports" ? <Text style={styles.priority}>{t("moderation.autoHidden")}</Text> : null}
        {item.resolved ? <Text style={styles.resolved}>{t("moderation.resolved")}</Text> : null}
        {(!item.resolved || item.hiddenSource) ? (item.resolved
          ? ["dismiss"] as const
          : ["dismiss", item.targetType === "incident" ? "close" : "hide"] as const).map((kind) => {
          const key = `${item.targetType}:${item.targetId}:${kind}`;
          const reason = reasons[key]?.trim();
          const label = kind === "dismiss" && item.hiddenSource ? "restore" : kind === "hide" && item.hiddenSource === "auto_reports" ? "confirmHide" : kind;
          return <View style={styles.controls} key={key}>
            <TextInput accessibilityLabel={`${t(`moderation.${label}`)} · ${t("moderation.reason")}`} maxLength={500}
              onChangeText={(value) => setReasons((values) => ({ ...values, [key]: value }))}
              placeholder={t("moderation.reasonPlaceholder")} style={styles.input} value={reasons[key] ?? ""} />
            <GradientButton disabled={!reason || action.isPending} label={t(`moderation.${label}`)}
              onPress={() => { if (reason) action.mutate({ id: item.targetId, target: item.targetType, kind, reason }); }} />
          </View>;
        }) : null}
      </View>) : <Text style={styles.meta}>{t("moderation.empty")}</Text>}
    {action.isError ? <Text accessibilityRole="alert" style={styles.error}>{t("moderation.actionError")}</Text> : null}
  </ScrollView></KeyboardAvoidingView></MapPopup>;
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: "transparent" },
    content: { padding: 20, gap: 14, width: "100%", maxWidth: 800, alignSelf: "center", paddingBottom: 48 },
    back: { color: theme.primaryText, fontSize: 15, fontWeight: "700" },
    title: { color: theme.ink, fontSize: 26, fontWeight: "800" },
    card: { backgroundColor: theme.surface, borderRadius: 16, padding: 16, gap: 10, ...theme.shadow },
    heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    itemTitle: { color: theme.ink, fontSize: 18, fontWeight: "800", flexShrink: 1 },
    priority: { color: theme.incidentText, backgroundColor: theme.incidentSubtle, borderRadius: 10, overflow: "hidden", paddingHorizontal: 9, paddingVertical: 5, fontSize: 14, lineHeight: 20, fontWeight: "800" },
    description: { color: theme.ink, lineHeight: 21 },
    meta: { color: theme.muted },
    resolved: { color: theme.success, fontWeight: "700" },
    controls: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
    input: { flexGrow: 1, minWidth: 140, minHeight: 44, borderWidth: 1, borderColor: theme.line, borderRadius: 10, paddingHorizontal: 12, color: theme.ink, backgroundColor: theme.surface, fontSize: 16 },
    error: { color: theme.danger },
  });
}
