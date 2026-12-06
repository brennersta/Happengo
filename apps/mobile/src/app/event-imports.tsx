import { useState } from "react";
import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { fetchClient } from "@/api/client";
import { useSignedIn } from "@/auth/useSignedIn";
import { EventExternalLink } from "@/events/EventExternalLink";
import { formatEventTime } from "@/events/mapEvents";
import { MapPopup } from "@/navigation/MapPopup";
import { useScreenActive } from "@/navigation/useScreenActive";
import { useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { GradientButton } from "@/theme/ui";

export default function EventImportsScreen() {
  const { t } = useTranslation();
  const active = useScreenActive((path) => path === "/event-imports");
  const signedIn = useSignedIn().data === true;
  const styles = useThemedStyles(createStyles);
  const queryClient = useQueryClient();
  const [input, setInput] = useState("");
  const [fileName, setFileName] = useState<string>();
  const [fileError, setFileError] = useState(false);
  const [pickingFile, setPickingFile] = useState(false);
  const [publishIds, setPublishIds] = useState<string[]>();
  const [resetIds, setResetIds] = useState<string[]>();
  const profile = useQuery({
    queryKey: ["my-profile"],
    enabled: active && signedIn,
    queryFn: async () => {
      const { data } = await fetchClient.GET("/v1/me");
      if (!data) throw new Error("profile");
      return data;
    },
  });
  const allowed = signedIn && profile.data?.isImportAdmin === true;
  const queueKey = ["event-imports", profile.data?.id];
  const pending = useQuery({
    queryKey: queueKey, enabled: active && allowed,
    queryFn: async () => {
      const { data } = await fetchClient.GET("/v1/admin/imports", { params: { query: { state: "pending" } } });
      if (!data) throw new Error("imports");
      return data;
    },
  });
  const importFile = useMutation({
    mutationFn: async () => {
      const body = parseImportJson(input);
      const { data } = await fetchClient.POST("/v1/admin/imports", { body });
      if (!data) throw new Error("import");
      return data;
    },
    onSuccess: async (result) => {
      setInput("");
      setFileName(undefined);
      const refreshed = [queryClient.invalidateQueries({ queryKey: queueKey })];
      if (result.updated?.length) {
        refreshed.push(queryClient.invalidateQueries({ queryKey: ["discover-events"] }));
        for (const { id } of result.updated) {
          if (id) refreshed.push(queryClient.invalidateQueries({ queryKey: ["event", id] }));
        }
      }
      await Promise.all(refreshed);
    },
  });
  const review = useMutation({
    mutationFn: async ({ id, publish }: { id: string; publish: boolean }) => {
      const params = { path: { id } };
      const result = publish
        ? await fetchClient.POST("/v1/admin/imports/{id}/publish", { params })
        : await fetchClient.POST("/v1/admin/imports/{id}/reject", { params });
      if (!result.response.ok) throw new Error("review");
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: queueKey });
      await queryClient.invalidateQueries({ queryKey: ["discover-events"] });
    },
  });
  const publishAll = useMutation({
    mutationFn: async (ids: string[]) => {
      const { data } = await fetchClient.POST("/v1/admin/imports/publish-all", { body: { ids } });
      if (!data) throw new Error("review");
      return data;
    },
    onSettled: async () => {
      setPublishIds(undefined);
      await queryClient.invalidateQueries({ queryKey: queueKey });
      await queryClient.invalidateQueries({ queryKey: ["discover-events"] });
    },
  });
  const resetPending = useMutation({
    mutationFn: async (ids: string[]) => {
      const { data } = await fetchClient.POST("/v1/admin/imports/reset-pending", { body: { ids } });
      if (!data) throw new Error("review");
      return data;
    },
    onSettled: async () => {
      setResetIds(undefined);
      await queryClient.invalidateQueries({ queryKey: queueKey });
    },
  });
  const reviewBusy = review.isPending || publishAll.isPending || resetPending.isPending;
  async function chooseJsonFile() {
    setFileError(false);
    setPickingFile(true);
    try {
      const type = Platform.OS === "web" ? ".json" : ["application/json", "text/json", "text/plain"];
      const result = await getDocumentAsync({ type });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset) throw new Error("import-format");
      if (Platform.OS === "web") URL.revokeObjectURL(asset.uri);
      if (!asset.name.toLowerCase().endsWith(".json")) throw new Error("import-format");
      const content = await (asset.file ?? new File(asset.uri)).text();
      parseImportJson(content);
      importFile.reset();
      setInput(content.replace(/^\uFEFF/, ""));
      setFileName(asset.name);
    } catch {
      setFileError(true);
    } finally {
      setPickingFile(false);
    }
  }

  if (!active) return null;

  return <MapPopup dialog="admin">
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={styles.title}>{t("eventImport.title")}</Text>
      {allowed ? <>
        <GradientButton label={t("eventImport.chooseFile")} variant="tonal"
          disabled={pickingFile || importFile.isPending || reviewBusy} onPress={() => void chooseJsonFile()} />
        {fileName ? <Text accessibilityLiveRegion="polite" style={styles.meta}>{t("eventImport.fileLoaded", { name: fileName })}</Text> : null}
        {fileError ? <Text accessibilityRole="alert" style={styles.error}>{t("eventImport.fileError")}</Text> : null}
        <TextInput accessibilityLabel={t("eventImport.json")} placeholder={t("eventImport.json")}
          placeholderTextColor={styles.meta.color} value={input} editable={!pickingFile && !importFile.isPending}
          onChangeText={(text) => { setInput(text); setFileName(undefined); setFileError(false); }}
          style={styles.input} multiline autoCapitalize="none" autoCorrect={false} />
        <GradientButton label={t("eventImport.add")} disabled={!input.trim() || pickingFile || importFile.isPending || reviewBusy}
          onPress={() => importFile.mutate()} />
        {importFile.data ? <View accessibilityLiveRegion="polite" style={styles.card}>
          <Text style={styles.heading}>{t("eventImport.result")}</Text>
          {(["created", "updated", "skipped", "invalid"] as const).map((kind) => <View key={kind}>
            <Text style={styles.meta}>{t(`eventImport.${kind}`)} · {(importFile.data[kind]?.length ?? 0)}</Text>
            {importFile.data[kind]?.map((item) => <Text style={styles.meta} key={item.index}>
              {item.index + 1} · {item.reason ?? item.id}
            </Text>)}
          </View>)}
        </View> : null}
        {importFile.isError ? <Text accessibilityRole="alert" style={styles.error}>{t("eventImport.importError")}</Text> : null}
        <Text accessibilityRole="header" style={styles.heading}>{t("eventImport.pending")}</Text>
        {Boolean(pending.data?.length) && !publishIds && !resetIds ? <>
          <GradientButton label={t("eventImport.publishAll")} disabled={reviewBusy || importFile.isPending}
            onPress={() => setPublishIds(pending.data?.map(({ id }) => id))} />
          <GradientButton label={t("eventImport.resetPending")} variant="tonal" disabled={reviewBusy || importFile.isPending}
            onPress={() => setResetIds(pending.data?.map(({ id }) => id))} />
        </> : null}
        {resetIds ? <View style={styles.card}>
          <Text style={styles.heading}>{t("eventImport.resetPendingConfirm", { count: resetIds.length })}</Text>
          <Text style={styles.meta}>{t("eventImport.resetPendingHelp")}</Text>
          <View style={styles.actions}>
            <GradientButton label={t("createEvent.cancel")} variant="tonal" disabled={resetPending.isPending}
              onPress={() => setResetIds(undefined)} />
            <GradientButton label={t("eventImport.resetPending")} variant="destructive" disabled={reviewBusy || importFile.isPending}
              onPress={() => resetPending.mutate(resetIds)} />
          </View>
        </View> : null}
        {resetPending.data ? <Text style={styles.meta} accessibilityLiveRegion="polite">
          {t("eventImport.resetPendingResult", resetPending.data)}
        </Text> : null}
        {publishIds ? <View style={styles.card}>
          <Text style={styles.heading}>{t("eventImport.publishAllConfirm", { count: publishIds.length })}</Text>
          <Text style={styles.meta}>{t("eventImport.publishAllHelp")}</Text>
          <View style={styles.actions}>
            <GradientButton label={t("createEvent.cancel")} variant="tonal" disabled={publishAll.isPending}
              onPress={() => setPublishIds(undefined)} />
            <GradientButton label={t("eventImport.publishAll")} disabled={reviewBusy || importFile.isPending}
              onPress={() => publishAll.mutate(publishIds)} />
          </View>
        </View> : null}
        {publishAll.data ? <Text style={styles.meta} accessibilityLiveRegion="polite">
          {t("eventImport.publishAllResult", publishAll.data)}
        </Text> : null}
        {pending.isPending ? <Text style={styles.meta}>{t("eventDetail.loading")}</Text> : pending.isError || review.isError || publishAll.isError || resetPending.isError
          ? <Text accessibilityRole="alert" style={styles.error}>{t("eventImport.requestError")}</Text> : null}
        {pending.data?.length === 0 ? <Text style={styles.meta}>{t("eventImport.empty")}</Text> : null}
        {pending.data?.map((event) => <View key={event.id} style={styles.card}>
          {event.coverPhotoUrl ? <Image source={{ uri: event.coverPhotoUrl }} style={styles.cover}
            accessibilityLabel={t("coverPhoto.label")} /> : null}
          <Text style={styles.heading}>{event.title}</Text>
          <Text style={styles.meta}>{formatEventTime(event, t("localeCode"))}</Text>
          <Text style={styles.meta}>{event.address}</Text>
          <Text style={styles.meta}>{event.latitude}, {event.longitude}</Text>
          <Text style={styles.meta}>{event.tags.map((tag) => t(`tags.${tag}`)).join(" · ")}</Text>
          {event.languages?.length ? <Text style={styles.meta}>
            {t("eventLanguage.label")} · {event.languages.map((language) => t(`profile.languages.${language}`)).join(" · ")}
          </Text> : null}
          {event.description ? <Text style={styles.meta}>{event.description}</Text> : null}
          {event.organiserName ? <Text style={styles.meta}>{event.organiserName}</Text> : null}
          {event.sourceLicense ? <Text style={styles.meta}>{event.sourceLicense}</Text> : null}
          <EventExternalLink externalUrl={event.sourceUrl} label={t("eventImport.source", { name: event.sourceName })} />
          <View style={styles.actions}>
            <GradientButton label={t("eventImport.publish")} disabled={reviewBusy || importFile.isPending}
              onPress={() => review.mutate({ id: event.id, publish: true })} />
            <GradientButton label={t("eventImport.reject")} variant="tonal" disabled={reviewBusy || importFile.isPending}
              onPress={() => review.mutate({ id: event.id, publish: false })} />
          </View>
        </View>)}
      </> : <Text style={styles.meta}>{signedIn && profile.isPending ? t("eventDetail.loading") : t("eventImport.denied")}</Text>}
    </ScrollView>
  </MapPopup>;
}

function parseImportJson(input: string) {
  const body: unknown = JSON.parse(input.replace(/^\uFEFF/, ""));
  if (!Array.isArray(body) || body.length < 1 || body.length > 100) throw new Error("import-format");
  return body;
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    content: { padding: 18, gap: 12 },
    title: { color: theme.ink, fontSize: 24, fontWeight: "800" },
    heading: { color: theme.ink, fontSize: 16, fontWeight: "700" },
    cover: { width: "100%", aspectRatio: 2.4, borderRadius: 10, backgroundColor: theme.surfaceMuted },
    card: { backgroundColor: theme.surface, borderRadius: 12, padding: 14, gap: 8 },
    meta: { color: theme.muted, fontSize: 14 },
    input: { minHeight: 112, padding: 12, textAlignVertical: "top", backgroundColor: theme.surface,
      borderRadius: 12, borderWidth: 1, borderColor: theme.line, color: theme.ink, fontSize: 16 },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    error: { color: theme.danger, fontSize: 14 },
  });
}
