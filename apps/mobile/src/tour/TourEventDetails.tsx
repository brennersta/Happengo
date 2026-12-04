import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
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
            <SoundWaves />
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

function SoundWaves() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg testID="tour-detail-waves" width="100%" height="100%" viewBox="0 0 480 120" preserveAspectRatio="xMidYMid slice" accessible={false}>
        <Defs>
          <LinearGradient id="tour-details-wave" x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor="#F4BEFF" stopOpacity={0.75} />
            <Stop offset="45%" stopColor="#FFD5E9" stopOpacity={0.46} />
            <Stop offset="100%" stopColor="#FFE0AA" stopOpacity={0.85} />
          </LinearGradient>
        </Defs>
        <Path d="M-16 82 C38 21 75 29 119 71 S188 114 229 66 S299 21 348 65 S425 101 496 23"
          fill="none" stroke="url(#tour-details-wave)" strokeWidth={1.4} opacity={0.74} />
        <Path d="M-16 91 C40 38 78 38 121 77 S188 116 230 74 S301 28 350 71 S429 101 496 34"
          fill="none" stroke="url(#tour-details-wave)" strokeWidth={1} opacity={0.57} />
        <Path d="M-16 101 C41 54 80 46 123 82 S189 117 232 82 S303 35 353 77 S433 101 496 45"
          fill="none" stroke="url(#tour-details-wave)" strokeWidth={1} opacity={0.39} />
        <Path d="M-16 112 C42 70 82 54 125 87 S190 118 234 90 S305 42 356 83 S437 101 496 56"
          fill="none" stroke="url(#tour-details-wave)" strokeWidth={0.9} opacity={0.24} />
        <Path d="M84 23v6m8-11v14m8-23v24m8-19v19m8-12v9m8-5v4 M330 24v4m8-11v14m8-20v23m8-29v32m8-23v22m8-14v11m8-7v4"
          fill="none" stroke="#FFF1E2" strokeWidth={2} strokeLinecap="round" opacity={0.22} />
      </Svg>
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
