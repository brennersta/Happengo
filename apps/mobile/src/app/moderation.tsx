import { VerificationReview } from "@/verification/VerificationRequests";
import { ProfileAvatar, VerificationBadge } from "@/profiles/ProfileIdentity";
import { VerificationPanel } from "@/profiles/VerificationPanel";
import { FullscreenDialog } from "@/navigation/FullscreenDialog";
import { moderationSummaryQuery } from "@/reports/moderationSummaryQuery";
import { useState } from "react";
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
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
type Target = "event" | "incident" | "comment" | "photo" | "user";
type QueueFilter = "all" | Target;
type ActionKind = "close" | "hide" | "dismiss" | "suspend" | "unsuspend" | "remove";

const targetPaths = { event: "events", incident: "incidents", comment: "comments", photo: "photos", user: "users" } as const;

export default function ModerationScreen() {
  const active = useScreenActive((path) => path === "/moderation");
  const { t } = useTranslation();
  const sheet = usePopupSheet();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const queryClient = useQueryClient();
  const [image, setImage] = useState<string>();
  const [ends, setEnds] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<QueueStatus>("open");
  const [section, setSection] = useState<"reports" | "verification" | "users">("reports");
  const [userSearch, setUserSearch] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [userPage, setUserPage] = useState(1);
  const [type, setType] = useState<QueueFilter>("all");
  const profile = useQuery({ ...myProfileQuery, enabled: active });
  const isModerator = profile.data?.isModerator === true;
  const summary = useQuery({ ...moderationSummaryQuery, enabled: active && isModerator });
  const users = useQuery({
    queryKey: ["moderation-users", submittedSearch, userPage],
    enabled: active && isModerator && section === "users",
    queryFn: async () => {
      const { data } = await fetchClient.GET("/v1/moderation/users", {
        params: { query: { query: submittedSearch, page: userPage } },
      });
      if (!data) throw new Error("moderation-users");
      return data;
    },
  });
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
  const suspendedUsers = useQuery({
    queryKey: ["moderation-suspended-users"],
    enabled: active && isModerator,
    queryFn: async () => {
      const { data } = await fetchClient.GET("/v1/moderation/suspended-users");
      if (!data) throw new Error("suspended-users");
      return data;
    },
  });
  const action = useMutation({
    mutationFn: async ({ id, target, kind, reason, eventId, until, contextTargetType, contextTargetId }: { id: string; target: Target; kind: ActionKind; reason: string; eventId?: string; until?: string; contextTargetType?: Target; contextTargetId?: string }) => {
      if (kind === "remove" && !eventId) throw new Error("moderation-action");
      const body = { reason };
      const result = kind === "remove"
        ? await fetchClient.POST("/v1/moderation/events/{eventId}/photos/{photoId}/remove", {
          params: { path: { eventId: eventId!, photoId: id } }, body,
        })
        : kind === "suspend"
          ? await fetchClient.POST("/v1/moderation/users/{id}/suspend", { params: { path: { id } }, body: { reason, until: until || null, contextTargetType, contextTargetId } })
        : kind === "dismiss"
        ? await fetchClient.POST("/v1/moderation/{target}/{id}/dismiss", {
          params: { path: { target: targetPaths[target], id } }, body,
        })
        : await fetchClient.POST(({
          close: "/v1/moderation/incidents/{id}/close",
          hide: target === "comment" ? "/v1/moderation/comments/{id}/hide" : "/v1/moderation/events/{id}/hide",
          unsuspend: "/v1/moderation/users/{id}/unsuspend",
        } as const)[kind], { params: { path: { id } }, body });
      if (!result.data) throw new Error("moderation-action");
    },
    onSuccess: async (_, action) => {
      await Promise.all(["moderation-queue", "moderation-summary", "my-profile", "admin-stats",
        "event", "discover-events", "my-events", "discover-incidents", "incident", "event-comments", "moderation-suspended-users", "moderation-users"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] })));
      setReasons((values) => {
        const updated = { ...values };
        const context = action.kind === "suspend" ? `${action.contextTargetType}:${action.contextTargetId}:` : "";
        delete updated[`${context}${action.target}:${action.id}:${action.kind}`];
        delete updated[`directory:${action.id}:${action.kind}`];
        return updated;
      });
    },
  });
  if (!active) return null;
  return <MapPopup reserveTabSpace={false} dialog="admin"><KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}><ScrollView contentContainerStyle={styles.content} style={styles.screen}>
    {sheet ? null : <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={styles.back}>‹ {t("eventDetail.back")}</Text></Pressable>}
    <Text style={styles.title}>{t("moderation.title")}</Text>
    {isModerator ? <>
      {summary.data ? <Text style={styles.meta}>{t("moderation.summary", summary.data)}</Text> : null}
      <Text style={styles.meta}>{t("verificationRequests.count", { count: summary.data?.pendingVerificationRequests ?? 0 })}</Text>
      <View style={styles.controls}>
        <GradientButton label={t("verificationRequests.reports")} disabled={section === "reports"} onPress={() => setSection("reports")} />
        <GradientButton label={t("verificationRequests.title")} disabled={section === "verification"} onPress={() => setSection("verification")} />
        <GradientButton label={t("moderation.users")} disabled={section === "users"} onPress={() => setSection("users")} />
      </View>
    </> : null}
    {isModerator && section === "verification" ? <VerificationReview /> : isModerator && section === "users" ? <View style={styles.card}>
      <TextInput accessibilityLabel={t("moderation.searchUsers")} placeholder={t("moderation.searchUsers")}
        maxLength={100} style={styles.input} value={userSearch} onChangeText={setUserSearch}
        onSubmitEditing={() => { setSubmittedSearch(userSearch.trim()); setUserPage(1); }} />
      <GradientButton label={t("moderation.searchUsers")} onPress={() => { setSubmittedSearch(userSearch.trim()); setUserPage(1); }} />
      {users.isPending && <ActivityIndicator />}
      {users.isError && <GradientButton label={t("discover.retry")} onPress={() => void users.refetch()} />}
      {users.data?.items.length === 0 && <Text style={styles.meta}>{t("moderation.noUsers")}</Text>}
      {users.data?.items.map((user) => {
        const name = user.displayName ?? t("comments.guest");
        const kind = user.isSuspended ? "unsuspend" : "suspend";
        const key = `directory:${user.userId}:${kind}`;
        const reason = reasons[key]?.trim();
        const until = ends[key]?.trim();
        const validDate = !until || Number.isFinite(Date.parse(until));
        return <View style={styles.card} key={user.userId}>
          <Pressable accessibilityRole="link" style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 }}
            onPress={() => router.push({ pathname: "/users/[id]", params: { id: user.userId } })}>
            <ProfileAvatar name={name} url={user.avatarUrl} />
            <Text style={styles.description}>{name}</Text>
          </Pressable>
          <VerificationBadge verification={user.verification} />
          <Text style={styles.meta}>{t("moderation.joined", { date: new Intl.DateTimeFormat(t("localeCode"), { dateStyle: "medium", timeZone: "Europe/Tallinn" }).format(new Date(user.createdAt)) })}</Text>
          <Text style={styles.meta}>{t("moderation.hostedCount", { count: user.hostedEventCount })}</Text>
          {user.isSuspended && <Text style={styles.meta}>{t("moderation.userSuspended")}</Text>}
          {(!user.isModerator || user.isSuspended) && <>
            <TextInput accessibilityLabel={t("moderation.reason")} placeholder={t("moderation.reasonPlaceholder")}
              maxLength={500} style={styles.input} value={reasons[key] ?? ""}
              onChangeText={(value) => setReasons((values) => ({ ...values, [key]: value }))} />
            {kind === "suspend" && <TextInput accessibilityLabel={t("moderation.suspendUntil")} placeholder={t("moderation.suspendUntil")}
              style={styles.input} value={ends[key] ?? ""} onChangeText={(value) => setEnds((values) => ({ ...values, [key]: value }))} />}
            <GradientButton label={t(`moderation.${kind}`)} disabled={!reason || !validDate || action.isPending}
              onPress={() => { if (reason) action.mutate({ kind, target: "user", id: user.userId, reason, until: until ? new Date(until).toISOString() : undefined }); }} />
          </>}
        </View>;
      })}
      <View style={styles.controls}>
        <GradientButton label={t("moderation.previousPage")} disabled={userPage === 1} onPress={() => setUserPage(userPage - 1)} />
        <GradientButton label={t("moderation.nextPage")} disabled={!users.data || userPage * users.data.pageSize >= users.data.totalCount}
          onPress={() => setUserPage(userPage + 1)} />
      </View>
      {action.isError && <Text accessibilityRole="alert" style={styles.error}>{t("moderation.actionError")}</Text>}
    </View> : <>
    {isModerator ? <>
      <View style={styles.controls}>
        {(["open", "resolved"] as const).map((value) => <GradientButton key={value} label={t(`moderation.status.${value}`)} disabled={value === status} onPress={() => setStatus(value)} />)}
      </View>
      <View style={styles.controls}>
        {(["all", "event", "incident", "comment", "photo", "user"] as const).map((value) => <GradientButton key={value} label={t(`moderation.filter.${value}`)} disabled={value === type} onPress={() => setType(value)} />)}
      </View>
    </> : null}
    {!isModerator ? <Text style={styles.meta}>{t("moderation.signIn")}</Text> : queue.isLoading ? <ActivityIndicator /> : queue.isError ? <Text accessibilityRole="alert" style={styles.error}>{t("moderation.error")}</Text>
      : queue.data?.length ? queue.data.map((item) => <View key={`${item.targetType}-${item.targetId}`} testID={`moderation-card-${item.targetType}-${item.targetId}`} style={styles.card}>
        <View style={styles.heading}><Text style={styles.itemTitle}>{item.title ?? (item.category ? t(`incidents.categories.${item.category}`) : t(`moderation.filter.${item.targetType}`))}</Text>{item.priorityReview ? <Text style={styles.priority}>{t("moderation.priority")}</Text> : null}</View>
        <Text style={styles.meta}>{t(`moderation.filter.${item.targetType}`)} · {t("moderation.reportCount", { count: item.reportCount })}</Text>
        <Text style={styles.meta}>{t("moderation.totalReports", { count: item.totalReportCount })}</Text>
        {item.subject ? <Text style={styles.meta}>{item.subject.displayName ?? t("comments.guest")}{item.subject?.isModerator ? ` · ${t("moderation.moderator")}` : ""}</Text> : null}
        {item.targetType === "user" && item.subject && <>
          <ProfileAvatar name={item.subject.displayName} url={item.subject.avatarUrl} size={128} />
          <VerificationBadge verification={item.subject.verification} />
          {item.subject.bio && <Text style={styles.description}>{item.subject.bio}</Text>}
          {item.subject.links?.map((link) => <Text style={styles.meta} key={link}>{link}</Text>)}
          <Text style={styles.meta}>{t("publicProfile.reportedDeletions", { count: item.subject.reportedDeletionCount ?? 0 })}</Text>
          <VerificationPanel id={item.subject.userId} verification={item.subject.verification} />
        </>}
        {item.commentBody ? <Text style={styles.description}>{item.commentBody}</Text> : null}
        {item.eventTitle ? <Text style={styles.meta}>{t("moderation.onEvent", { title: item.eventTitle })}</Text> : null}
        {item.contextEventTitle ? <Text style={styles.meta}>{t("moderation.reportedFrom", { title: item.contextEventTitle })}</Text> : null}
        {item.subject?.isModerator ? <Text style={styles.meta}>{t("moderation.moderatorRestriction")}</Text> : null}
        {item.photo ? <>
          <Text style={styles.meta}>{t("moderation.uploadedBy", { name: item.subject?.displayName ?? t("comments.guest") })}</Text>
          {item.hostDisplayName ? <Text style={styles.meta}>{t("moderation.onEvent", { title: `${item.eventTitle ?? ""} (${item.hostDisplayName})` })}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={t("photos.open")} onPress={() => setImage(item.photo?.url)}>
            <Image source={{ uri: item.photo.thumbUrl }} style={styles.preview} />
          </Pressable>
        </> : null}
        {item.photos.map((photo) => <View key={photo.id} style={styles.controls}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("photos.open")} onPress={() => setImage(photo.url)}>
            <Image source={{ uri: photo.thumbUrl }} style={styles.preview} />
          </Pressable>
          {!item.subject?.isModerator ? <>
            <TextInput accessibilityLabel={t("moderation.reason")} style={styles.input}
              value={reasons[photo.id] ?? ""} maxLength={500}
              onChangeText={(value) => setReasons((current) => ({ ...current, [photo.id]: value }))} />
            <GradientButton label={t("moderation.removePhoto")} disabled={!reasons[photo.id]?.trim() || action.isPending}
              onPress={() => action.mutate({ id: photo.id, eventId: item.targetId, target: "photo", kind: "remove", reason: reasons[photo.id]!.trim() })} />
          </> : null}
        </View>)}
        {item.description ? <Text style={styles.description}>{item.description}</Text> : null}
        {item.address ? <Text style={styles.meta}>{item.address}</Text> : null}
        <Text style={styles.meta}>{item.reasons.map((reason) => t(`reports.reasons.${reason}`)).join(" · ")}</Text>
        {item.hiddenSource === "auto_reports" ? <Text style={styles.priority}>{t("moderation.autoHidden")}</Text> : null}
        {item.hiddenSource === "moderator" ? <Text style={styles.priority}>{t("moderation.itemState.hidden")}</Text> : null}
        {item.isClosed ? <Text style={styles.resolved}>{t("moderation.closed")}</Text>
          : item.resolved ? <Text style={styles.resolved}>{t("moderation.resolved")}</Text> : null}
        {availableActions(item).map((kind) => {
          const target = kind === "suspend" ? "user" : item.targetType;
          const id = kind === "suspend" ? item.subject?.userId : item.targetId;
          if (!id) return null;
          const context = kind === "suspend" ? `${item.targetType}:${item.targetId}:` : "";
          const key = `${context}${target}:${id}:${kind}`;
          const reason = reasons[key]?.trim();
          const label = kind === "remove" ? "removePhoto" : kind === "dismiss" && item.resolved && item.hiddenSource ? "restore" : kind === "hide" && item.hiddenSource === "auto_reports" ? "confirmHide" : kind;
          return <View style={styles.controls} key={key}>
            <TextInput accessibilityLabel={`${t(`moderation.${label}`)} · ${t("moderation.reason")}`} maxLength={500}
              onChangeText={(value) => setReasons((values) => ({ ...values, [key]: value }))}
              placeholder={t("moderation.reasonPlaceholder")} style={styles.input} value={reasons[key] ?? ""} />
            {kind === "suspend" ? <TextInput accessibilityLabel={t("moderation.suspendUntil")} style={styles.input}
              placeholder={t("moderation.suspendUntil")} value={ends[key] ?? ""}
              onChangeText={(until) => setEnds((values) => ({ ...values, [key]: until }))} /> : null}
            <GradientButton disabled={!reason || action.isPending || Boolean(ends[key] && !Number.isFinite(Date.parse(ends[key]!)))} label={t(`moderation.${label}`)}
              onPress={() => {
                if (reason) action.mutate({ id, target, kind, reason, eventId: item.eventId ?? undefined,
                  until: ends[key] ? new Date(ends[key]).toISOString() : undefined,
                  contextTargetType: item.targetType, contextTargetId: item.targetId });
              }} />
          </View>;
        })}
      </View>) : <Text style={styles.meta}>{t("moderation.empty")}</Text>}
    {isModerator ? <View style={styles.card}>
      <Text style={styles.itemTitle}>{t("moderation.suspendedUsers")}</Text>
      {suspendedUsers.data?.length === 0 ? <Text style={styles.meta}>{t("moderation.noSuspendedUsers")}</Text> : null}
      {suspendedUsers.data?.map((user) => {
        const key = `user:${user.userId}:unsuspend`;
        const reason = reasons[key]?.trim();
        return <View style={styles.card} key={user.userId}>
          <Text style={styles.description}>{user.displayName ?? t("comments.guest")}</Text>
          <Text style={styles.meta}>{user.reason}</Text>
          <TextInput accessibilityLabel={t("moderation.reason")} maxLength={500}
            onChangeText={(value) => setReasons((values) => ({ ...values, [key]: value }))}
            placeholder={t("moderation.reasonPlaceholder")} style={styles.input} value={reasons[key] ?? ""} />
          <GradientButton disabled={!reason || action.isPending} label={t("moderation.unsuspend")}
            onPress={() => { if (reason) action.mutate({ id: user.userId, target: "user", kind: "unsuspend", reason }); }} />
        </View>;
      })}
    </View> : null}
    {action.isError ? <Text accessibilityRole="alert" style={styles.error}>{t("moderation.actionError")}</Text> : null}
    </>}
  </ScrollView>
    <FullscreenDialog visible={Boolean(image)} onClose={() => setImage(undefined)} label={t("photos.open")}>
      <View style={styles.modal}>
        {image ? <Image source={{ uri: image }} resizeMode="contain" style={styles.full} /> : null}
        <GradientButton label={t("photos.close")} onPress={() => setImage(undefined)} />
      </View>
    </FullscreenDialog>
  </KeyboardAvoidingView></MapPopup>;
}

function availableActions(item: { resolved: boolean; hiddenSource: string | null; targetType: Target; subject: { isModerator: boolean; isSuspended: boolean } | null }): ActionKind[] {
  if (item.resolved) return item.hiddenSource ? ["dismiss"] : [];
  if (item.subject?.isModerator) return ["dismiss"];
  const actions: ActionKind[] = ["dismiss"];
  if (item.targetType === "incident") actions.push("close");
  if (item.targetType === "photo") actions.push("remove");
  if (item.targetType === "event" || item.targetType === "comment") actions.push("hide");
  if (item.subject && !item.subject.isModerator && !item.subject.isSuspended) actions.push("suspend");
  return actions;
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
    preview: { width: 96, height: 72, borderRadius: 8 },
    modal: { flex: 1, backgroundColor: theme.page, padding: 16, gap: 12 },
    full: { width: "100%", flex: 1 },
    controls: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
    input: { flexGrow: 1, minWidth: 140, minHeight: 44, borderWidth: 1, borderColor: theme.line, borderRadius: 10, paddingHorizontal: 12, color: theme.ink, backgroundColor: theme.surface, fontSize: 16 },
    error: { color: theme.danger },
  });
}
