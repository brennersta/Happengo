import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { usePreventRemove } from "expo-router";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { fetchClient } from "@/api/client";
import { problemCode } from "@/api/problemCopy";
import type { MapEvent } from "./mapEvents";
import { pickEventPhotos, type PreparedPhoto } from "./coverPhoto";
import { updateSavedEventLists } from "./updateSavedEventLists";

export const photoLimit = 10;
type PendingPhoto = PreparedPhoto & { key: number; state: "ready" | "uploading" | "failed" | "done" };

const editRetries = new Map<string, PreparedPhoto[]>();

export function useEventPhotoUploads(shareToken?: string, editingEventId?: string | null) {
  const client = useQueryClient();
  const { t } = useTranslation();
  const [photos, setPhotos] = useState<PendingPhoto[]>(() =>
    (editingEventId ? editRetries.get(editingEventId) ?? [] : []).map((photo, index) => ({
      ...photo, key: index + 1, state: "failed",
    })));
  const [progress, setProgress] = useState<{ current: number; total: number }>();
  const [error, setError] = useState<string>();
  const [picking, setPicking] = useState(false);
  const cancelled = useRef(false);
  const running = useRef(false);
  const pickInFlight = useRef(false);
  const sequence = useRef(photos.length);

  usePreventRemove(Boolean(progress), () => setError("leave-warning"));

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!running.current) return;
      event.preventDefault();
      event.returnValue = t("photos.leaveWarning");
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [t]);

  async function pick(remaining: number) {
    if (running.current || pickInFlight.current || remaining < 1) return [];
    pickInFlight.current = true;
    setPicking(true);
    setError(undefined);
    try {
      const selected = (await pickEventPhotos(remaining)).map((item) => ({
        ...item, key: ++sequence.current, state: "ready" as const,
      }));
      setPhotos((items) => [...items.filter((item) => item.state !== "done"), ...selected]);
      return selected;
    } catch (failure) {
      setError(failure instanceof Error && failure.message === "invalid_photo" ? failure.message : "pick");
      return [];
    } finally {
      pickInFlight.current = false;
      setPicking(false);
    }
  }

  function store(data: MapEvent) {
    client.setQueryData(shareToken ? ["event", data.id, shareToken] : ["event", data.id], data);
    updateSavedEventLists(client, data);
  }

  async function upload(eventId: string, selected = photos.filter((photo) => photo.state !== "done"), coverKey?: number) {
    if (running.current) return 0;
    if (!selected.length) {
      if (editingEventId !== undefined) editRetries.delete(eventId);
      return 0;
    }
    const retry = new Set(selected);
    cancelled.current = false;
    running.current = true;
    setError(undefined);
    let succeeded = 0;
    try {
      for (const [index, item] of selected.entries()) {
        if (cancelled.current) break;
        setProgress({ current: index + 1, total: selected.length });
        setPhotos((items) => items.map((photo) => photo.key === item.key ? { ...photo, state: "uploading" } : photo));
        try {
          const updated = await uploadOne(eventId, item, shareToken, () => cancelled.current, item.key === coverKey);
          store(updated);
          succeeded++;
          retry.delete(item);
          setPhotos((items) => items.map((photo) => photo.key === item.key ? { ...photo, state: "done" } : photo));
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : "upload");
          setPhotos((items) => items.map((photo) => photo.key === item.key ? { ...photo, state: "failed" } : photo));
        }
      }
    } finally {
      if (editingEventId !== undefined) {
        if (retry.size) editRetries.set(eventId, [...retry].map(({ uri, bytes }) => ({ uri, bytes })));
        else editRetries.delete(eventId);
      }
      running.current = false;
      setProgress(undefined);
    }
    return selected.length - succeeded;
  }

  async function remove(eventId: string, photoId: string) {
    const result = await fetchClient.DELETE("/v1/events/{eventId}/photos/{photoId}", {
      params: { path: { eventId, photoId }, query: { shareToken } },
    });
    if (result.data) store(result.data);
    else if (!result.response.ok) throw new Error(problemCode(result.error, "remove"));
  }

  async function setCover(eventId: string, photoId: string) {
    const result = await fetchClient.PUT("/v1/events/{eventId}/photos/{photoId}/cover", { params: { path: { eventId, photoId } } });
    if (!result.data) throw new Error(problemCode(result.error, "upload"));
    store(result.data);
  }

  return { photos, progress, error, picking, pick, upload, remove, setCover,
    drop: (key: number) => {
      const dropped = photos.find((item) => item.key === key);
      if (editingEventId && dropped) {
        const remaining = editRetries.get(editingEventId)?.filter((item) => item.bytes !== dropped.bytes) ?? [];
        if (remaining.length) editRetries.set(editingEventId, remaining);
        else editRetries.delete(editingEventId);
      }
      setPhotos((items) => items.filter((item) => item.key !== key));
    },
    cancel: () => { cancelled.current = true; },
  };
}

async function uploadOne(eventId: string, photo: PreparedPhoto, shareToken: string | undefined, cancelled: () => boolean, asCover: boolean) {
  const form = new FormData();
  if (Platform.OS === "web") form.append("file", new Blob([photo.bytes], { type: "image/jpeg" }), "photo.jpg");
  else form.append("file", { uri: photo.uri, type: "image/jpeg", name: "photo.jpg" } as unknown as Blob);

  const request = () => fetchClient.POST("/v1/events/{eventId}/photos", {
    params: { path: { eventId }, query: { shareToken, asCover: asCover || undefined } },
    body: { file: "photo.jpg" },
    bodySerializer: () => form,
  });
  let result = await request();
  if ([429, 503].includes(result.response.status) && !cancelled()) {
    const header = result.response.headers.get("Retry-After");
    const seconds = header === null ? 5 : Number(header);
    await new Promise((resolve) => setTimeout(resolve, (Number.isFinite(seconds) ? Math.max(0, seconds) : 5) * 1000));
    if (!cancelled()) result = await request();
  }
  if (!result.data) throw new Error(problemCode(result.error, "upload"));
  return result.data;
}
