import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { EventWaves } from "@/events/EventWaves";
import { useTranslation } from "react-i18next";
import { attendanceCountsMessage } from "@/events/attendanceCopy";
import { EventCoverImage } from "@/events/EventCoverImage";
import { type MapEvent } from "@/events/mapEvents";
import { MapPopup } from "@/navigation/MapPopup";
import { typography } from "@/theme/theme";
import { useAnchorRef, useTourAnchor } from "./tourAnchors";
import { tourPreviewColors as colors } from "./tourPreviewColors";

export function TourEventDetails({ event }: { event: MapEvent }) {
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  const compact = height < 680;
  const ref = useAnchorRef();
  useTourAnchor("details", ref);

  return (
    <View pointerEvents="box-none" style={styles.host}>
      <MapPopup dialog="tour" onClose={() => {}} fitContent>
        <View ref={ref} collapsable={false} testID="tour-details" style={[styles.content, compact && styles.compactContent]}>
          <View testID="tour-detail-cover" style={[styles.cover, compact && styles.compactCover]}>
            <EventCoverImage uri={event.coverPhotoUrl} tag={event.tags[0]} />
            <EventWaves testID="tour-detail-waves" />
          </View>
          <Text testID="tour-card-title" accessibilityRole="header" style={styles.title}>{t("tour.previewEventName")}</Text>
          <View style={styles.chips}>
            {event.tags.map((tag) => (
              <View key={tag} style={styles.chip}>
                <Text style={styles.chipText}>{t(`tags.${tag}`)}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.description}>{t("tour.previewEventDescription")}</Text>
          <View testID="tour-detail-facts" style={[styles.facts, compact && styles.compactFacts]}>
            <TourFact icon="calendar-outline" label={t("eventDetail.when")} value={t("tour.previewEventTime")} />
            <TourFact icon="location-outline" label={t("eventDetail.where")} value={t("tour.previewEventPlace")} />
            <TourFact icon="people-outline" label={t("eventDetail.attendees")} value={attendanceCountsMessage(t, event)} />
          </View>
        </View>
      </MapPopup>
    </View>
  );
}

function TourFact({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <View accessible accessibilityRole="text" accessibilityLabel={`${label}: ${value}`} style={styles.fact}>
      <Ionicons name={icon} size={16} color={colors.coral} />
      <Text style={styles.factText}>{value}</Text>
    </View>
  );
}


const styles = StyleSheet.create({
  host: { ...StyleSheet.absoluteFill, zIndex: 24 },
  content: { padding: 14, gap: 8, backgroundColor: colors.background },
  compactContent: { paddingVertical: 10, gap: 6 },
  cover: { height: 100, borderRadius: 12, overflow: "hidden" },
  compactCover: { height: 56 },
  title: { ...typography.heading, color: colors.text, fontSize: 24, lineHeight: 28 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { backgroundColor: colors.footer, borderRadius: 12, paddingHorizontal: 9, paddingVertical: 3 },
  chipText: { color: colors.secondary, fontSize: 14, lineHeight: 18, fontWeight: "600" },
  description: { color: colors.secondary, fontSize: 14, lineHeight: 20 },
  facts: { gap: 3 },
  compactFacts: { flexDirection: "row", flexWrap: "wrap", columnGap: 14 },
  fact: { maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 8 },
  factText: { flexShrink: 1, color: colors.secondary, fontSize: 14, lineHeight: 18 },
});
