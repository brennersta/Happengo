import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useThemedStyles } from "@/theme/ThemeProvider";
import { GradientButton } from "@/theme/ui";
import type { Palette } from "@/theme/theme";
import type { MapEvent } from "./mapEvents";
import { PhotoUploadProgress } from "./EventPhotoPicker";
import { photoLimit, useEventPhotoUploads } from "./useEventPhotoUploads";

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
    dateStyle: "medium", timeStyle: "short", hourCycle: "h23", timeZone: "Europe/Tallinn",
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
    copy: { color: theme.ink, fontSize: 14, lineHeight: 20 },
  });
}
