import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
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
  const ref = useAnchorRef();
  useTourAnchor("details", ref);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <MapPopup dialog="tour" onClose={() => {}}>
        <View ref={ref} collapsable={false} testID="tour-details" style={styles.content}>
          <Text testID="tour-card-title" style={styles.title}>{event.title}</Text>
          <Text style={styles.text}>{formatEventTime(event, t("localeCode"))}</Text>
          <Text style={styles.text}>{displayAddress(event.address) ?? t("discover.addressUnavailable")}</Text>
          {event.description ? <Text numberOfLines={3} style={styles.text}>{event.description}</Text> : null}
          <View style={styles.chips}>
            {event.tags.map((tag) => <Chip key={tag} label={t(`tags.${tag}`)} />)}
          </View>
        </View>
      </MapPopup>
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    content: { padding: 18, gap: 8 },
    title: { color: theme.ink, ...typography.heading },
    text: { color: theme.ink, fontSize: 16 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  });
}
