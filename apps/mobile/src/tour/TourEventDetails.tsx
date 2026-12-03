import { Platform, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useTranslation } from "react-i18next";
import { attendanceCountsMessage } from "@/events/attendanceCopy";
import { EventCoverImage } from "@/events/EventCoverImage";
import { EventFactRow } from "@/events/EventFactRow";
import { mapPopupPlacement } from "@/navigation/mapPopupLayout";
import { displayAddress } from "@/events/displayAddress";
import { formatEventTime, type MapEvent } from "@/events/mapEvents";
import { MapPopup } from "@/navigation/MapPopup";
import { useThemedStyles } from "@/theme/ThemeProvider";
import { typography, type Palette } from "@/theme/theme";
import { Chip } from "@/theme/ui";
import { useAnchorRef, useTourAnchor } from "./tourAnchors";

export function TourEventDetails({ event }: { event: MapEvent }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const dialog = mapPopupPlacement(width, Platform.OS === "web", "tour") === "dialog";
  const ref = useAnchorRef();
  useTourAnchor("details", ref);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <MapPopup dialog="tour" onClose={() => {}}>
        <View ref={ref} collapsable={false} testID="tour-details" style={[styles.content, dialog && styles.columns]}>
          <View testID="tour-detail-cover" style={[styles.cover, dialog && styles.coverColumn]}>
            <EventCoverImage uri={event.coverPhotoUrl} tag={event.tags[0]} />
          </View>
          <View style={styles.eventInfo}>
            <Text style={styles.example}>{t("tour.example")}</Text>
            <Text testID="tour-card-title" accessibilityRole="header" style={styles.title}>{event.title}</Text>
            <View style={styles.chips}>
              {event.tags.map((tag) => <Chip key={tag} label={t(`tags.${tag}`)} />)}
            </View>
            {event.description ? <Text style={styles.text}>{event.description}</Text> : null}
            <View testID="tour-detail-facts" style={styles.facts}>
              <EventFactRow icon="calendar-outline" label={t("eventDetail.when")} value={formatEventTime(event, t("localeCode"))} />
              <EventFactRow icon="location-outline" label={t("eventDetail.where")} value={displayAddress(event.address) ?? t("discover.addressUnavailable")} />
              <EventFactRow icon="people-outline" label={t("eventDetail.attendees")} value={attendanceCountsMessage(t, event)} />
            </View>
          </View>
        </View>
      </MapPopup>
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    content: { padding: 16, gap: 12 },
    columns: { flexDirection: "row", alignItems: "stretch" },
    cover: { height: 100, borderRadius: 12, overflow: "hidden" },
    coverColumn: { width: 116, height: "auto" },
    eventInfo: { flex: 1, minWidth: 0, gap: 6 },
    example: { color: theme.muted, fontSize: 14, lineHeight: 20 },
    facts: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.line, paddingTop: 6, gap: 4 },
    title: { color: theme.ink, ...typography.heading },
    text: { color: theme.ink, fontSize: 16 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  });
}
