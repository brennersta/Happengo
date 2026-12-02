import { FullscreenDialog } from "@/navigation/FullscreenDialog";
import { useEffect, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { useTranslation } from "react-i18next";
import { useThemedStyles } from "@/theme/ThemeProvider";
import { GradientButton } from "@/theme/ui";
import type { Palette } from "@/theme/theme";
import { ReportAction } from "@/reports/ReportAction";
import { problemMessageKey } from "@/api/problemCopy";
import { EventCoverImage } from "./EventCoverImage";
import type { MapEvent } from "./mapEvents";
import { PhotoUploadProgress } from "./EventPhotoPicker";
import { photoLimit, useEventPhotoUploads } from "./useEventPhotoUploads";

export function EventPhotoGallery({ event, shareToken, signedIn, onExpired }: {
  event: MapEvent; shareToken?: string; signedIn: boolean; onExpired: () => void;
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const uploads = useEventPhotoUploads(shareToken);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [authorOpen, setAuthorOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string>();
  const photos = event.photos ?? [];
  const index = Math.min(selected, Math.max(0, photos.length - 1));
  const photo = photos[index];
  const wide = width >= 768;

  useEffect(() => {
    if (!lightbox || Platform.OS !== "web") return;
    function keys(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        setLightbox(false);
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        event.stopImmediatePropagation();
        const step = event.key === "ArrowLeft" ? -1 : 1;
        setSelected((value) => Math.min(photos.length - 1, Math.max(0, value + step)));
        setConfirm(false);
        setAuthorOpen(false);
      }
    }
    window.addEventListener("keydown", keys, true);
    return () => window.removeEventListener("keydown", keys, true);
  }, [lightbox, photos.length]);

  const open = (next: number) => {
    setSelected(next);
    setConfirm(false);
    setAuthorOpen(false);
    setError(undefined);
    setLightbox(true);
  };
  const select = (next: number) => {
    setSelected(next);
    setConfirm(false);
    setAuthorOpen(false);
  };
  function measure(layout: LayoutChangeEvent) {
    setOffset(layout.nativeEvent.layout.width);
  }
  async function remove() {
    if (!photo || removing) return;
    setRemoving(true);
    setError(undefined);
    try {
      await uploads.remove(event.id, photo.id);
      if (photos.length === 1) setLightbox(false);
      setConfirm(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "remove");
    } finally { setRemoving(false); }
  }
  const thumbnails = (inDialog: boolean) => <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={styles.thumbs}>
    {photos.map((item, position) => <Pressable key={item.id} accessibilityRole="button"
      accessibilityState={{ selected: position === index }} accessibilityLabel={t("photos.number", { current: position + 1, total: photos.length })}
      onPress={() => select(position)} style={[styles.thumb, position === index && styles.thumbOn]}>
      <EventCoverImage uri={item.thumbUrl} tag={event.tags[0]} onExpired={onExpired} />
      {inDialog && item.moderationState !== "none" ? <View style={styles.reviewDot} /> : null}
    </Pressable>)}
  </ScrollView>;

  if (!photo) {
    if (event.photosEnabled === false) return null;
    return <View style={styles.hero}><EventCoverImage uri={event.coverPhotoUrl} tag={event.tags[0]} onExpired={onExpired} /></View>;
  }
  return <View style={styles.gallery} testID="event-photo-gallery">
    <View style={styles.hero} onLayout={measure}>
      {wide ? <Pressable accessibilityRole="button" accessibilityLabel={t("photos.open")} onPress={() => open(index)} style={styles.image}>
        <EventCoverImage uri={photo.url} tag={event.tags[0]} onExpired={onExpired} />
      </Pressable> : <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator
        onScroll={(native) => { if (offset > 0) setSelected(Math.round(native.nativeEvent.contentOffset.x / offset)); }}
        scrollEventThrottle={32}>
        {photos.map((item, position) => <Pressable key={item.id} accessibilityRole="button"
          accessibilityLabel={t("photos.number", { current: position + 1, total: photos.length })}
          onPress={() => open(position)} style={{ width: offset, height: 180 }}>
          <EventCoverImage uri={item.url} tag={event.tags[0]} onExpired={onExpired} />
        </Pressable>)}
      </ScrollView>}
      <Text pointerEvents="none" style={styles.counter}>{t("photos.number", { current: index + 1, total: photos.length })}</Text>
      {photo.moderationState !== "none" ? <Text pointerEvents="none" style={styles.review}>{t(`moderation.itemState.${photo.moderationState}`)}</Text> : null}
    </View>
    {wide ? thumbnails(false) : <View style={styles.dots}>
      {photos.map((item, position) => <View key={item.id} style={[styles.dot, index === position && styles.dotOn]} />)}
    </View>}
    <FullscreenDialog visible={lightbox} onClose={() => setLightbox(false)} label={t("photos.open")}>
      <View accessibilityViewIsModal style={styles.dialog} testID="event-photo-lightbox">
        <ScrollView contentContainerStyle={styles.dialogContent}>
          <View style={styles.nav}>
            <GradientButton label={t("photos.previous")} disabled={index === 0} onPress={() => select(index - 1)} />
            <Text accessibilityLiveRegion="polite" style={styles.copy}>{t("photos.number", { current: index + 1, total: photos.length })}</Text>
            <GradientButton label={t("photos.next")} disabled={index === photos.length - 1} onPress={() => select(index + 1)} />
            <Pressable accessibilityRole="button" accessibilityLabel={t("photos.close")} onPress={() => setLightbox(false)} style={styles.close}><Text style={styles.closeText}>×</Text></Pressable>
          </View>
          <View style={styles.full} accessible accessibilityLabel={t("photos.alt", { title: event.title, current: index + 1, total: photos.length })}>
            <EventCoverImage uri={photo.url} tag={event.tags[0]} onExpired={onExpired} resizeMode="contain" />
          </View>
          {thumbnails(true)}
          {photo.uploadedByDisplayName ? (signedIn && event.photosEnabled !== false
            && (!photo.canDelete || (event.isOwner && photo.uploadedByUserId !== event.hostUserId))
            ? <Pressable accessibilityRole="button" onPress={() => setAuthorOpen(!authorOpen)} style={styles.close}>
              <Text style={styles.copy}>{t("photos.uploadedBy", { name: photo.uploadedByDisplayName })}</Text>
            </Pressable> : <Text style={styles.copy}>{t("photos.uploadedBy", { name: photo.uploadedByDisplayName })}</Text>) : null}
          {authorOpen ? <ReportAction key={photo.uploadedByUserId} targetType="user" targetId={photo.uploadedByUserId}
            contextEventId={event.id} shareToken={shareToken} isOwn={event.isOwner && photo.uploadedByUserId === event.hostUserId}
            signedIn={signedIn} variant="link" /> : null}
          {photo.canDelete ? <>
            {confirm ? <Text style={styles.copy}>{t("photos.removeConfirm")}</Text> : null}
            <GradientButton label={t(confirm ? "photos.confirmRemove" : "photos.remove")}
              disabled={removing} onPress={() => confirm ? void remove() : setConfirm(true)} />
          </> : <ReportAction key={photo.id} targetType="photo" targetId={photo.id} shareToken={shareToken} signedIn={signedIn} variant="link" />}
          {error ? <Text accessibilityRole="alert" style={styles.copy}>{t(problemMessageKey(error, "photos.removeError"))}</Text> : null}
        </ScrollView>
      </View>
    </FullscreenDialog>
  </View>;
}

export function EventPhotoUploader({ event, shareToken, suspended }: { event: MapEvent; shareToken?: string; suspended: boolean }) {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const uploads = useEventPhotoUploads(shareToken);
  const pending = uploads.photos.filter((item) => item.state === "failed");
  const capacity = photoLimit - (event.photoCount ?? 0);
  const eligible = event.canUploadPhotos && !suspended;
  const full = capacity <= 0 && !suspended && event.photosEnabled
    && (event.isOwner || event.myAttendanceStatus === "attending");
  if (!eligible && !full && !uploads.progress) return null;
  const date = event.photoUploadsClosesAt ? new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Tallinn",
  }).format(new Date(event.photoUploadsClosesAt)) : null;
  return <View style={styles.gallery}>
    {eligible ? <>
      <GradientButton label={`${t("photos.addMany")} (${event.photoCount ?? 0}/${photoLimit})`} disabled={uploads.picking || Boolean(uploads.progress)}
        onPress={() => void uploads.pick(capacity).then((photos) => uploads.upload(event.id, photos))} />
      {date ? <Text style={styles.copy}>{t("photos.until", { date })}</Text> : null}
      {pending.length > 0 && !uploads.progress ? <GradientButton label={t("photos.retry")} onPress={() => void uploads.upload(event.id, pending)} /> : null}
    </> : full ? <GradientButton label={t("photos.full")} disabled onPress={() => undefined} /> : null}
    <PhotoUploadProgress uploads={uploads} />
  </View>;
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    gallery: { gap: 8, minWidth: 0 },
    hero: { height: 180, borderRadius: 18, overflow: "hidden" },
    image: { width: "100%", height: "100%" },
    counter: { position: "absolute", bottom: 8, right: 8, color: theme.ink, backgroundColor: theme.surface, padding: 6, borderRadius: 8, fontSize: 14 },
    review: { position: "absolute", bottom: 8, left: 8, color: theme.ink, backgroundColor: theme.surface, padding: 6, borderRadius: 8, fontSize: 14 },
    dots: { flexDirection: "row", justifyContent: "center", gap: 6 },
    dot: { backgroundColor: theme.line, width: 7, height: 7, borderRadius: 4 },
    dotOn: { backgroundColor: theme.primary },
    dialog: { flex: 1, backgroundColor: theme.page },
    dialogContent: { padding: 16, alignSelf: "center", width: "100%", maxWidth: 960, gap: 12 },
    nav: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", justifyContent: "space-between", gap: 6 },
    copy: { color: theme.ink, fontSize: 14, lineHeight: 20 },
    close: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "center" },
    closeText: { color: theme.ink, fontSize: 24 },
    full: { height: 300, borderRadius: 10, overflow: "hidden" },
    thumbs: { flexDirection: "row", gap: 8, paddingVertical: 2 },
    thumb: { height: 54, width: 64, overflow: "hidden", borderRadius: 8, borderWidth: 2, borderColor: theme.line },
    thumbOn: { borderColor: theme.primary },
    reviewDot: { position: "absolute", width: 8, height: 8, borderRadius: 4, backgroundColor: theme.primary, top: 3, right: 3 },
  });
}
