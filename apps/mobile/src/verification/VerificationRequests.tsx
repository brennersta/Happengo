import { createElement, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Linking, Platform, Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { fetchClient } from "@/api/client";
import { problemCode } from "@/api/problemCopy";
import { useTheme } from "@/theme/ThemeProvider";
import { GradientButton } from "@/theme/ui";
import { ProfileAvatar, VerificationBadge } from "@/profiles/ProfileIdentity";
import type { components } from "@happengo/api-client";

const types = ["business", "organization", "person"] as const;
type RequestItem = components["schemas"]["RequesterVerificationResponse"];
type ReviewItem = components["schemas"]["ModeratorVerificationResponse"];
type Form = { type: string; label: string; proofUrl: string; message: string };

export function requestState(request: RequestItem | undefined, verified: boolean, suspended: boolean, now: number) {
  if (verified || suspended) return "hidden";
  if (request?.status === "pending") return "pending";
  if (request?.status === "rejected" && request.decidedAt && Date.parse(request.decidedAt) + 172_800_000 > now) return "cooldown";
  return "ready";
}

function validIdentity(type: string, label: string) {
  return types.some((value) => value === type) && label.length >= 2 && label.length <= 40
    && !/:\/\/|\bwww\.|\b[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)*\.[a-z]{2,}\b|\p{Cc}/iu.test(label);
}

export function validRequest(form: Form) {
  const { type, label, proofUrl, message } = form;
  try {
    const url = new URL(proofUrl);
    return validIdentity(type, label) && /^https:\/\/[^\s]+$/i.test(proofUrl) && proofUrl.length <= 300
      && url.href.length <= 300 && !url.username && !url.password && !url.hostname.startsWith("[")
      && !/^\d+(?:\.\d+){3}$/.test(url.hostname)
      && !/\p{Cc}/u.test(proofUrl) && message.length > 0 && message.length <= 500
      && (message.match(/\n/g)?.length ?? 0) <= 10 && !/\p{Cc}/u.test(message.replaceAll("\n", ""));
  } catch {
    return false;
  }
}

function TypePicker({ type, select }: { type: string; select: (value: string) => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
    {types.map((value) => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: type === value }}
      onPress={() => select(value)} style={{ minHeight: 44, padding: 8, justifyContent: "center",
        borderRadius: 8, backgroundColor: type === value ? theme.primarySubtle : theme.surfaceMuted }}>
      <Text style={{ color: theme.ink, fontSize: 14 }}>{t(`publicProfile.${value}`)}</Text>
    </Pressable>)}
  </View>;
}

function Field({ label, value, set, max, multiline = false }: {
  label: string; value: string; set: (value: string) => void; max: number; multiline?: boolean;
}) {
  const theme = useTheme();
  return <TextInput value={value} onChangeText={set} accessibilityLabel={label} placeholder={label}
    placeholderTextColor={theme.muted} maxLength={max} multiline={multiline}
    style={{ color: theme.ink, fontSize: 16, minHeight: 44, padding: 9, borderWidth: 1, borderRadius: 8, borderColor: theme.line }} />;
}

export function RequestVerification({ suspended, userId }: { suspended: boolean; userId: string }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const client = useQueryClient();
  const key = ["verification-request", "latest", userId];
  const latest = useQuery({ queryKey: key, queryFn: async () => {
    const { data, response } = await fetchClient.GET("/v1/me/verification-requests/latest");
    if (!response.ok) throw new Error("latest");
    return data ?? null;
  } });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Form>({ type: "business", label: "", proofUrl: "", message: "" });
  const cleaned = { ...form, label: form.label.trim(), proofUrl: form.proofUrl.trim(), message: form.message.replaceAll("\r\n", "\n").trim() };
  const submit = useMutation({
    mutationFn: async () => {
      const { data, error } = await fetchClient.POST("/v1/me/verification-requests", { body: cleaned });
      if (!data) throw new Error(problemCode(error, "failed"));
      return data;
    },
    onSuccess: async (data) => {
      client.setQueryData(key, data);
      setOpen(false);
      setForm({ type: "business", label: "", proofUrl: "", message: "" });
      await client.invalidateQueries({ queryKey: ["moderation-summary"] });
    },
    onError: () => { void client.invalidateQueries({ queryKey: key }); },
  });
  const request = latest.data ?? undefined;
  const [now, setNow] = useState(Date.now);
  const retryAt = request?.status === "rejected" && request.decidedAt
    ? Date.parse(request.decidedAt) + 172_800_000 : 0;
  useEffect(() => {
    if (!retryAt) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, retryAt - Date.now()));
    return () => clearTimeout(timer);
  }, [retryAt]);
  const state = requestState(request, false, suspended, now);
  const copy = { color: theme.ink, fontSize: 14 } as const;
  const update = (name: keyof Form, value: string) => setForm((current) => ({ ...current, [name]: value }));
  return <View style={{ gap: 8 }}>
    {latest.isPending ? <Text style={copy}>{t("publicProfile.loading")}</Text> : latest.isError ? <>
      <Text accessibilityRole="alert" style={copy}>{t("verificationRequests.failed")}</Text>
      <GradientButton label={t("discover.retry")} onPress={() => void latest.refetch()} />
    </> : <>
      {request?.status === "pending" && <>
        <Text style={copy}>{t("verificationRequests.pending")}</Text>
        <Text style={copy}>{t(`publicProfile.${request.type}`)} · {request.label}</Text>
        <Text style={copy}>{request.message}</Text>
      </>}
      {request?.status === "rejected" && <>
        <Text style={copy}>{t("verificationRequests.rejected")}</Text>
        <Text style={copy}>{request.decisionReason}</Text>
        {state === "cooldown" && request.decidedAt && <Text style={copy}>{t("verificationRequests.tryAgain", {
          time: new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short", hourCycle: "h23", timeZone: "Europe/Tallinn" })
            .format(Date.parse(request.decidedAt) + 172_800_000),
        })}</Text>}
      </>}
      {state === "ready" && (open ? <>
        <TypePicker type={form.type} select={(type) => update("type", type)} />
        <Field label={t("publicProfile.label")} value={form.label} set={(value) => update("label", value)} max={40} />
        <Field label={t("verificationRequests.proof")} value={form.proofUrl} set={(value) => update("proofUrl", value)} max={300} />
        <Field label={t("verificationRequests.message")} value={form.message} set={(value) => update("message", value)} max={500} multiline />
        <GradientButton label={t("verificationRequests.send")} disabled={!validRequest(cleaned) || submit.isPending} onPress={() => submit.mutate()} />
      </> : <>
        <Text style={copy}>{t("verificationRequests.help")}</Text>
        <GradientButton label={t("verificationRequests.request")} onPress={() => setOpen(true)} />
      </>)}
      {submit.isError && <Text accessibilityRole="alert" style={copy}>{t(`verificationRequests.errors.${submit.error.message}`, {
        defaultValue: t("verificationRequests.failed"),
      })}</Text>}
    </>}
    <Pressable accessibilityRole="link" style={{ minHeight: 44, justifyContent: "center" }} onPress={() => router.push("/contact" as never)}>
      <Text style={{ ...copy, color: theme.primaryText }}>{t("verificationRequests.otherQuestions")}</Text>
    </Pressable>
  </View>;
}

export function VerificationReview() {
  const { t } = useTranslation();
  const theme = useTheme();
  const queue = useQuery({ queryKey: ["verification-request", "queue"], queryFn: async () => {
    const { data } = await fetchClient.GET("/v1/moderation/verification-requests");
    if (!data) throw new Error("requests");
    return data;
  } });
  if (queue.isPending) return <Text style={{ color: theme.ink }}>{t("publicProfile.loading")}</Text>;
  if (queue.isError) return <GradientButton label={t("discover.retry")} onPress={() => void queue.refetch()} />;
  if (!queue.data.length) return <Text style={{ color: theme.ink }}>{t("verificationRequests.empty")}</Text>;
  return <>{queue.data.map((item) => <ReviewCard key={item.id} item={item} />)}</>;
}

function ReviewCard({ item }: { item: ReviewItem }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useQueryClient();
  const [type, setType] = useState(item.type);
  const [label, setLabel] = useState(item.label);
  const [reason, setReason] = useState("");
  const decision = useMutation({
    mutationFn: async (approve: boolean) => {
      const params = { path: { id: item.id } };
      const result = await (approve
        ? fetchClient.POST("/v1/moderation/verification-requests/{id}/approve", { params, body: { reason: reason.trim(), type, label: label.trim() } })
        : fetchClient.POST("/v1/moderation/verification-requests/{id}/reject", { params, body: { reason: reason.trim() } }));
      if (!result.response.ok) throw new Error("decision");
    },
    onSuccess: async () => {
      await Promise.all(["verification-request", "moderation-summary", "my-profile", "public-profile", "event", "discover-events"]
        .map((key) => client.invalidateQueries({ queryKey: [key] })));
    },
  });
  const copy = { color: theme.ink, fontSize: 16 } as const;
  return <View style={{ padding: 12, gap: 8, backgroundColor: theme.surface, borderRadius: 10 }}>
    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
      <ProfileAvatar name={item.displayName} url={item.avatarUrl} />
      <Text style={copy}>{item.displayName ?? t("comments.guest")}</Text>
      <VerificationBadge verification={item.verification} />
    </View>
    <Text style={copy}>{t(`publicProfile.${item.type}`)} · {item.label}</Text>
    <Text style={copy}>{item.message}</Text>
    {Platform.OS === "web" ? createElement("a", { href: item.proofUrl, target: "_blank",
      rel: "noopener noreferrer nofollow ugc", style: { display: "flex", alignItems: "center", minHeight: 44, color: theme.primaryText,
        overflowWrap: "anywhere" } }, item.proofUrl)
      : <Pressable accessibilityRole="link" style={{ minHeight: 44, justifyContent: "center" }} onPress={() => void Linking.openURL(item.proofUrl)}>
        <Text style={{ ...copy, color: theme.primaryText }}>{item.proofUrl}</Text>
      </Pressable>}
    <TypePicker type={type} select={setType} />
    <Field label={t("publicProfile.label")} value={label} set={setLabel} max={40} />
    <Field label={t("publicProfile.reason")} value={reason} set={setReason} max={500} multiline />
    <GradientButton label={t("verificationRequests.approve")} disabled={decision.isPending || !reason.trim() || !validIdentity(type, label.trim())} onPress={() => decision.mutate(true)} />
    <GradientButton label={t("verificationRequests.reject")} disabled={decision.isPending || !reason.trim()} onPress={() => decision.mutate(false)} />
    {decision.isError && <Text accessibilityRole="alert" style={copy}>{t("verificationRequests.failed")}</Text>}
  </View>;
}
