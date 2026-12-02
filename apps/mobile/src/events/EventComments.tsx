import { problemCode, problemMessageKey } from "@/api/problemCopy";
import { ReportAction } from "@/reports/ReportAction";
import { useRef, useState, type ComponentRef } from "react";
import { Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { myProfileQuery } from "@/auth/myProfileQuery";
import { fetchClient } from "@/api/client";
import { useThemedStyles } from "@/theme/ThemeProvider";
import { textSize, type Palette } from "@/theme/theme";
import { Chip, GradientButton } from "@/theme/ui";
import { commentBody, commentPhaseLabel } from "./commentCopy";

const path = "/v1/events/{eventId}/comments";

export function EventComments({ eventId, shareToken, signedIn, participating, cancelled, enabled = true, isHost = false, suspended = false }: {
  eventId: string;
  shareToken?: string;
  signedIn: boolean;
  participating: boolean;
  cancelled: boolean;
  enabled?: boolean;
  isHost?: boolean;
  suspended?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const client = useQueryClient();
  const [draft, setDraft] = useState("");
  const [name, setName] = useState("");
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const nameRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [reportAuthor, setReportAuthor] = useState<string>();
  const canCompose = signedIn && participating && !cancelled && enabled;
  const profile = useQuery({ ...myProfileQuery, enabled: signedIn });
  const needsName = profile.data?.displayName === null;
  const [confirmId, setConfirmId] = useState<string>();
  const queryKey = ["event-comments", eventId, shareToken, signedIn] as const;
  const comments = useInfiniteQuery({
    queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await fetchClient.GET(path, {
        params: { path: { eventId }, query: { cursor: pageParam, shareToken } }, signal,
      });
      if (!data) throw new Error("comment-list");
      return data;
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const post = useMutation({
    mutationFn: async (body: string) => {
      const current = await client.fetchQuery(myProfileQuery);
      if (current.displayName === null) {
        const displayName = name.trim();
        if (!displayName) throw new Error("comment-name");
        const { data } = await fetchClient.PUT("/v1/me/display-name", { body: { displayName } });
        if (!data) throw new Error("comment-name");
        client.setQueryData(myProfileQuery.queryKey, data);
        void client.invalidateQueries({ queryKey: ["event-comments"] });
      }
      const { data, error } = await fetchClient.POST(path, { params: { path: { eventId }, query: { shareToken } }, body: { body } });
      if (!data) throw new Error(problemCode(error, "comment-post"));
      return data;
    },
    onSuccess: async (comment) => {
      await client.cancelQueries({ queryKey, exact: true });
      const previous = client.getQueryData<typeof comments.data>(queryKey);
      if (previous?.pages.length) {
        client.setQueryData(queryKey, {
          ...previous,
          pages: previous.pages.map((page, index) => index === 0 ? { ...page, items: [comment, ...page.items.filter((item) => item.id !== comment.id)] } : page),
        });
      } else {
        void client.invalidateQueries({ queryKey, exact: true });
      }
      setDraft("");
    },
  });
  const remove = useMutation({
    mutationFn: async (commentId: string) => {
      const { response } = await fetchClient.DELETE("/v1/events/{eventId}/comments/{commentId}", {
        params: { path: { eventId, commentId }, query: { shareToken } },
      });
      if (!response.ok) throw new Error("comment-delete");
    },
    onSuccess: async () => {
      setConfirmId(undefined);
      await client.invalidateQueries({ queryKey, exact: true });
    },
  });
  const body = commentBody(draft);
  const items = comments.data?.pages.flatMap((page) => page.items) ?? [];
  const dateFormat = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Tallinn" });

  if (!enabled && !isHost) return <Text style={styles.meta}>{t("comments.disabled")}</Text>;

  return <View style={styles.section}>
    <Text accessibilityRole="header" style={styles.heading}>{t("comments.title")}</Text>
    {canCompose ? <View style={styles.composer}>
      {needsName && <>
        <Text style={styles.meta}>{t("comments.name")}</Text>
        <TextInput ref={nameRef} accessibilityLabel={t("comments.name")} value={name}
          onChangeText={setName} maxLength={40} editable={!suspended && !post.isPending} style={styles.nameInput} />
      </>}
      <TextInput ref={inputRef} accessibilityLabel={t("comments.placeholder")} placeholder={t("comments.placeholder")}
        placeholderTextColor={styles.meta.color} value={draft} onChangeText={setDraft}
        maxLength={1000} multiline editable={!suspended && !post.isPending} style={styles.input} />
      <GradientButton label={t("comments.post")} disabled={suspended || post.isPending}
        onPress={() => {
          if (!body) inputRef.current?.focus();
          else if (needsName && !name.trim()) nameRef.current?.focus();
          else post.mutate(body);
        }} />
    </View> : !enabled ? <Text style={styles.meta}>{t("comments.hiddenFromOthers")}</Text>
      : signedIn && !suspended && <Text style={styles.meta}>{t(cancelled ? "comments.closed" : "comments.participate")}</Text>}
    {post.isError && <Text accessibilityRole="alert" style={styles.error}>{t(problemMessageKey(post.error?.message, "comments.postError"))}</Text>}
    {comments.isError && <View>
      <Text accessibilityRole="alert" style={styles.error}>{t("comments.listError")}</Text>
      {!comments.hasNextPage && <Action label={t("comments.retry")} onPress={() => void comments.refetch()} />}
    </View>}
    {comments.isSuccess && items.length === 0 && <Text style={styles.meta}>{t("comments.empty")}</Text>}
    {items.map((item) => {
      const name = item.authorDisplayName || t("comments.guest");
      const canReport = enabled && signedIn && profile.data?.id != null && item.authorUserId !== profile.data.id;
      return <View key={item.id} style={styles.item}>
        <View style={styles.header}>
          <CommentAvatar photo={item.authorPhotoUrl} name={name} />
          <View style={styles.authorInfo}>
            {canReport ? <Pressable accessibilityRole="button"
              accessibilityState={{ expanded: reportAuthor === item.id }}
              onPress={() => setReportAuthor(reportAuthor === item.id ? undefined : item.id)}>
              <Text style={styles.name}>{name}</Text>
            </Pressable> : <Text style={styles.name}>{name}</Text>}
            <Text style={styles.meta}>{dateFormat.format(new Date(item.createdAt))}</Text>
          </View>
          <Chip label={t(commentPhaseLabel(item.phase))} />
        </View>
        <Text style={styles.body}>{item.body}</Text>
        {item.moderationState !== "none" && item.moderationState ? <Chip label={t(`moderation.itemState.${item.moderationState}`)} /> : null}
        {canReport ? <ReportAction targetType="comment" targetId={item.id} shareToken={shareToken} signedIn variant="link" /> : null}
        {canReport && reportAuthor === item.id ? <ReportAction targetType="user" targetId={item.authorUserId}
          contextEventId={eventId} shareToken={shareToken} signedIn variant="link" /> : null}
        {item.canDelete && (confirmId === item.id ? <View style={styles.composer}>
          <Text style={styles.meta}>{t("comments.confirm")}</Text>
          {remove.isError && <Text accessibilityRole="alert" style={styles.error}>{t("comments.deleteError")}</Text>}
          <View style={styles.actions}>
            <Action label={t("comments.delete")} disabled={remove.isPending} onPress={() => remove.mutate(item.id)} />
            <Action label={t("comments.keep")} disabled={remove.isPending} onPress={() => setConfirmId(undefined)} />
          </View>
        </View> : <Action label={t("comments.delete")} disabled={remove.isPending} onPress={() => {
          remove.reset();
          setConfirmId(item.id);
        }} />)}
      </View>;
    })}
    {comments.hasNextPage && <Action label={t("comments.older")} disabled={comments.isFetching}
      onPress={() => void comments.fetchNextPage()} />}
  </View>;
}

function Action({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const styles = useThemedStyles(createStyles);
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={styles.action}>
    <Text style={styles.actionText}>{label}</Text>
  </Pressable>;
}

function CommentAvatar({ photo, name }: { photo: string | null; name: string }) {
  const styles = useThemedStyles(createStyles);
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join("").toUpperCase();
  return photo && photo !== failedPhoto
    ? <Image source={{ uri: photo }} style={styles.avatar} onError={() => setFailedPhoto(photo)} />
    : <View style={styles.avatar}><Text style={styles.name}>{initials}</Text></View>;
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    section: { borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 16, gap: 12 },
    heading: { color: theme.ink, fontSize: textSize.title, fontWeight: "800" },
    composer: { gap: 8 },
    item: { backgroundColor: theme.surfaceMuted, borderRadius: 12, padding: 12, gap: 8 },
    header: { flexDirection: "row", alignItems: "center", gap: 8 },
    avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: theme.primarySubtle, alignItems: "center", justifyContent: "center" },
    authorInfo: { flex: 1 },
    name: { color: theme.ink, fontWeight: "700" },
    meta: { color: theme.muted, fontSize: textSize.caption, lineHeight: 20 },
    body: { color: theme.ink, fontSize: textSize.body, lineHeight: 22 },
    nameInput: { borderWidth: 1, borderColor: theme.line, borderRadius: 10, padding: 10, color: theme.ink, fontSize: textSize.control },
    input: { borderWidth: 1, borderColor: theme.line, minHeight: 72, borderRadius: 10, padding: 10, color: theme.ink, fontSize: textSize.control, textAlignVertical: "top" },
    error: { color: theme.danger },
    actions: { flexDirection: "row", gap: 16 },
    action: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
    actionText: { color: theme.primaryText, fontWeight: "700" },
  });
}
