import { ActivityIndicator, Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useThemedStyles } from "@/theme/ThemeProvider";
import { GradientButton } from "@/theme/ui";
import type { Palette } from "@/theme/theme";
import { problemMessageKey } from "@/api/problemCopy";
import type { components } from "@happengo/api-client";
import { photoGridColumns } from "./coverPhotoGeometry";
import { photoLimit, type useEventPhotoUploads } from "./useEventPhotoUploads";

type Uploads = ReturnType<typeof useEventPhotoUploads>;

export function EventPhotoPicker({ remote, removed, onRemove, uploads, disabled, cover, onCover, occupied }: {
  remote: components["schemas"]["EventPhotoResponse"][];
  removed: ReadonlySet<string>;
  onRemove: (id: string) => void;
  uploads: Uploads;
  disabled: boolean;
  occupied: number;
  cover?: string | number;
  onCover: (id: string | number) => void;
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const columns = photoGridColumns(width);
  const tiles = [
    ...remote.filter((photo) => !removed.has(photo.id)).map((photo) => ({
      key: photo.id, image: photo.thumbUrl, state: photo.moderationState, remove: () => onRemove(photo.id),
    })),
    ...uploads.photos.map((photo) => ({ key: photo.key, image: photo.uri, state: photo.state, remove: () => uploads.drop(photo.key) })),
  ];
  const count = tiles.length;
  const coverKey = tiles.some((tile) => tile.key === cover) ? cover : tiles[0]?.key;
  const busy = disabled || uploads.picking || Boolean(uploads.progress);
  const tileSize = { width: `${100 / columns}%` as `${number}%` };
  const available = Math.max(0, photoLimit - occupied);
  const full = count >= available;
  return <View style={styles.section}>
    <Text style={styles.title}>{t("photos.organizerPhotos")} · {count}/{available}</Text>
    <View testID="event-photo-grid" style={styles.grid}>
      {tiles.map((tile, index) => <View key={tile.key} style={[styles.cell, tileSize]}>
        <View testID="event-photo-tile" style={styles.tile}>
          <Image source={{ uri: tile.image }} style={styles.image} accessibilityLabel={t("photos.number", { current: index + 1, total: count })} />
          <Pressable accessibilityRole="button" accessibilityLabel={t("photos.remove")} disabled={busy}
            onPress={tile.remove} style={styles.remove}><Text style={styles.removeText}>×</Text></Pressable>
          {tile.state === "uploading" ? <ActivityIndicator style={styles.spinner} /> : null}
          {tile.state === "failed" || tile.state === "under_review" || tile.state === "hidden" || tile.key === coverKey
            ? <Text style={styles.caption}>{tile.state === "failed" ? t("photos.retry")
              : tile.state === "under_review" || tile.state === "hidden" ? t(`moderation.itemState.${tile.state}`) : t("photos.cover")}</Text> : null}
        </View>
        {tile.key !== coverKey && tile.state !== "under_review" && tile.state !== "hidden" ? (
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => onCover(tile.key)} style={styles.coverAction}>
            <Text style={styles.addText}>{t("photos.setCover")}</Text>
          </Pressable>
        ) : null}
      </View>)}
      {!full ? <View style={[styles.cell, tileSize]}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("photos.add")} accessibilityState={{ disabled: busy }}
          disabled={busy} onPress={() => void uploads.pick(available - count)} style={[styles.tile, styles.add]}>
          <Text style={styles.addText}>{t("photos.add")}</Text>
        </Pressable>
      </View> : null}
    </View>
    {full ? <GradientButton label={t("photos.full")} accessibilityLabel={t("photos.add")} disabled onPress={() => undefined} /> : null}
    <PhotoUploadProgress uploads={uploads} />
  </View>;
}

export function PhotoUploadProgress({ uploads }: { uploads: Uploads }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const { progress, error } = uploads;
  return <>
    {progress ? <View style={styles.section}>
      <Text accessibilityLiveRegion="polite" style={styles.meta}>{t("photos.progress", progress)}</Text>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: progress.total, now: progress.current - 1 }} style={styles.progress}>
        <View style={[styles.progressFill, { width: `${100 * (progress.current - 1) / progress.total}%` }]} />
      </View>
      <GradientButton label={t("photos.stop")} onPress={uploads.cancel} />
    </View> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>
      {t(problemMessageKey(error, error === "pick" ? "coverPhoto.pickError" : error === "leave-warning" ? "photos.leaveWarning" : "photos.uploadError"))}
    </Text> : null}
  </>;
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    section: { gap: 8 },
    title: { color: theme.ink, fontSize: 16, fontWeight: "700" },
    meta: { color: theme.muted, fontSize: 14 },
    grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -3 },
    cell: { paddingHorizontal: 3, paddingVertical: 4 },
    tile: { aspectRatio: 1, minHeight: 72, borderRadius: 10, overflow: "hidden", backgroundColor: theme.surfaceMuted },
    image: { width: "100%", height: "100%" },
    remove: { width: 44, height: 44, position: "absolute", right: 0, top: 0, backgroundColor: theme.surface, borderRadius: 10, alignItems: "center", justifyContent: "center" },
    removeText: { color: theme.ink, fontSize: 22 },
    caption: { position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: theme.surface, color: theme.ink, padding: 4, fontSize: 14 },
    coverAction: { minHeight: 44, alignItems: "center", justifyContent: "center" },
    add: { alignItems: "center", justifyContent: "center", padding: 4 },
    addText: { color: theme.primaryText, fontSize: 14, fontWeight: "700", textAlign: "center" },
    spinner: { position: "absolute", left: 6, top: 6 },
    progress: { backgroundColor: theme.surfaceMuted, borderRadius: 4, height: 8, overflow: "hidden" },
    progressFill: { backgroundColor: theme.primary, height: "100%" },
    error: { color: theme.danger, fontSize: 14 },
  });
}
