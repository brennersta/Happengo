import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { fetchClient } from "@/api/client";
import { useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";

const options = [
  ["lovedIt", "❤️"],
  ["fun", "🔥"],
  ["wouldGoAgain", "👍"],
] as const;
type Reaction = (typeof options)[number][0];

export function EventReactions({ eventId, endAt, shareToken, disabled }: {
  eventId: string;
  endAt: string;
  shareToken?: string;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const [now, setNow] = useState(Date.now);
  const end = Date.parse(endAt);
  const ended = now >= end;
  useEffect(() => {
    if (!Number.isFinite(end) || ended) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, Math.min(end - now, 2_147_483_647)));
    return () => clearTimeout(timer);
  }, [end, ended, now]);
  const queryClient = useQueryClient();
  const queryKey = ["event-reactions", eventId, shareToken];
  const params = { path: { eventId }, query: { shareToken } };
  const query = useQuery({
    queryKey,
    enabled: ended,
    retry: false,
    queryFn: async () => {
      const { data } = await fetchClient.GET("/v1/events/{eventId}/reactions", { params });
      if (!data) throw new Error("event reactions unavailable");
      return data;
    },
  });
  const mutation = useMutation({
    mutationFn: async (reaction: Reaction) => {
      const { data } = await fetchClient.PUT("/v1/events/{eventId}/reactions", { params, body: { reaction } });
      if (!data) throw new Error("event reaction failed");
      return data;
    },
    onSuccess: (data) => queryClient.setQueryData(queryKey, data),
  });

  if (!ended || !query.data) return null;
  const reactions = query.data;
  return (
    <View testID="event-reactions" style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>{t("eventReactions.title")}</Text>
      <View style={styles.options}>
        {options.map(([kind, emoji]) => {
          const selected = reactions.selected === kind;
          return (
            <Pressable key={kind} accessibilityRole="button"
              accessibilityLabel={`${t(`eventReactions.${kind}`)}, ${reactions[kind]}`}
              accessibilityState={{ selected }} disabled={disabled || mutation.isPending || selected}
              onPress={() => mutation.mutate(kind)} style={[styles.option, selected && styles.selected]}>
              <Text style={styles.emoji}>{emoji}</Text>
              <Text style={styles.label}>{t(`eventReactions.${kind}`)}</Text>
              <Text style={styles.count}>{reactions[kind]}</Text>
            </Pressable>
          );
        })}
      </View>
      {mutation.isError ? <Text accessibilityRole="alert" style={styles.error}>{t("eventReactions.error")}</Text> : null}
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    section: { backgroundColor: theme.surface, borderRadius: 16, padding: 14, gap: 10 },
    title: { color: theme.ink, fontSize: 16, fontWeight: "700" },
    options: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    option: { flexBasis: 80, flexGrow: 1, minHeight: 76, alignItems: "center", justifyContent: "center", gap: 4, padding: 6, borderWidth: 1, borderColor: theme.line, borderRadius: 12 },
    selected: { backgroundColor: theme.primarySubtle, borderColor: theme.primary },
    emoji: { fontSize: 22 },
    label: { color: theme.ink, fontSize: 14, textAlign: "center" },
    count: { color: theme.muted, fontSize: 14 },
    error: { color: theme.danger, fontSize: 14 },
  });
}
