import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pressable, Switch, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { fetchClient } from "@/api/client";
import { useTheme } from "@/theme/ThemeProvider";
import { GradientButton } from "@/theme/ui";

const types = ["business", "organization", "person"] as const;
type VerificationType = typeof types[number];
type Action = "verify" | "unverify" | "clear" | "remove";

export function VerificationPanel({ id, verification }: { id: string; verification?: { type: string; label: string } | null }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useQueryClient();
  const [type, setType] = useState<VerificationType>(types.find((value) => value === verification?.type) ?? "business");
  const [label, setLabel] = useState(verification?.label ?? "");
  const [reason, setReason] = useState("");
  const [resolveReports, setResolveReports] = useState(true);
  const inputStyle = { color: theme.ink, fontSize: 16, minHeight: 44, padding: 10, borderWidth: 1, borderRadius: 10, borderColor: theme.line };
  const mutation = useMutation({
    mutationFn: async (action: Action) => {
      const params = { path: { id } };
      const body = { reason: reason.trim() };
      const result = await (action === "verify"
        ? fetchClient.POST("/v1/moderation/users/{id}/verify", { params, body: { ...body, type, label: label.trim() } })
        : action === "unverify" ? fetchClient.POST("/v1/moderation/users/{id}/unverify", { params, body })
        : action === "clear" ? fetchClient.POST("/v1/moderation/users/{id}/clear-profile", { params, body })
        : fetchClient.POST("/v1/moderation/users/{id}/remove-avatar", { params, body: { ...body, resolveReports } }));
      if (!result.response.ok) throw new Error("profile-moderation");
    },
    onSuccess: async () => {
      setReason("");
      await Promise.all(["public-profile", "moderation-queue", "moderation-summary", "my-profile", "event", "discover-events", "event-comments"]
        .map((key) => client.invalidateQueries({ queryKey: [key] })));
    },
  });
  const disabled = mutation.isPending || !reason.trim();
  return <View style={{ padding: 16, gap: 8, backgroundColor: theme.surface, borderRadius: 14 }}>
    <Text style={{ color: theme.ink, fontSize: 18, fontWeight: "700" }}>{t("publicProfile.verification")}</Text>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {types.map((value) => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: type === value }}
        onPress={() => setType(value)} style={{ minHeight: 44, paddingHorizontal: 10, borderRadius: 8, justifyContent: "center",
          backgroundColor: type === value ? theme.primarySubtle : theme.surfaceMuted }}>
        <Text style={{ color: theme.ink, fontSize: 14 }}>{t(`publicProfile.${value}`)}</Text>
      </Pressable>)}
    </View>
    <TextInput value={label} onChangeText={setLabel} maxLength={40} style={inputStyle}
      accessibilityLabel={t("publicProfile.label")} placeholder={t("publicProfile.label")} placeholderTextColor={theme.muted} />
    <TextInput value={reason} onChangeText={setReason} maxLength={500} style={inputStyle}
      accessibilityLabel={t("publicProfile.reason")} placeholder={t("publicProfile.reason")} placeholderTextColor={theme.muted} />
    <GradientButton label={t(verification ? "publicProfile.update" : "publicProfile.verify")}
      disabled={disabled || label.trim().length < 2} onPress={() => mutation.mutate("verify")} />
    {verification ? <GradientButton label={t("publicProfile.unverify")} disabled={disabled} onPress={() => mutation.mutate("unverify")} /> : null}
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Switch accessibilityLabel={t("publicProfile.resolveReports")} value={resolveReports} onValueChange={setResolveReports} />
      <Text style={{ color: theme.ink, fontSize: 14, flexShrink: 1 }}>{t("publicProfile.resolveReports")}</Text>
    </View>
    <GradientButton label={t("publicProfile.removePhoto")} disabled={disabled} onPress={() => mutation.mutate("remove")} />
    <GradientButton label={t("publicProfile.clear")} disabled={disabled} onPress={() => mutation.mutate("clear")} />
    {mutation.isError ? <Text accessibilityRole="alert" style={{ color: theme.danger }}>{t("publicProfile.error")}</Text> : null}
  </View>;
}
