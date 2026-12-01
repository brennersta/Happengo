import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import type { components } from "@happengo/api-client";
import { EventTimingChoices } from "@/events/EventTimingChoices";
import { uniqueFriendTags } from "@/friends/friendTags";
import { MapPopup } from "@/navigation/MapPopup";
import { useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { Chip } from "@/theme/ui";
import { useAnchorRef, useTourAnchor } from "./tourAnchors";

export function TourCreatePreview({ friends }: { friends: boolean }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const section = friends ? "friends" : "when";
  const ref = useAnchorRef();
  useTourAnchor(section, ref);
  const queryClient = useQueryClient();
  const savedTags = uniqueFriendTags(queryClient.getQueryData<components["schemas"]["FriendResponse"][]>(["friends"]) ?? []);
  const tags = savedTags.length ? savedTags : [t("tour.exampleFamily"), t("tour.exampleWork")];

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} testID="tour-create-form">
      <MapPopup onClose={() => {}}>
        <View style={styles.content}>
          <Text style={styles.title}>{t("createEvent.heading")}</Text>
          <Text style={styles.text}>{t("tour.example")}</Text>
          <View ref={ref} collapsable={false} testID={`tour-${section}`} style={styles.section}>
            {friends ? (
              <>
                <Text style={styles.label}>{t("createEvent.visibility")}</Text>
                <View style={styles.chips}><Chip selected label={t("createEvent.friendsOnly")} /></View>
                <Text style={styles.label}>{t("createEvent.inviteByTag")}</Text>
                <View style={styles.chips}>
                  {tags.slice(0, 3).map((tag, index) => <Chip key={tag} selected={index === 0} label={tag} />)}
                </View>
              </>
            ) : (
              <EventTimingChoices choice="now" duration={60} />
            )}
          </View>
        </View>
      </MapPopup>
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    content: { padding: 18, gap: 8 },
    title: { color: theme.ink, fontSize: 24, fontWeight: "800" },
    text: { color: theme.ink, fontSize: 15 },
    section: { gap: 8, padding: 5 },
    label: { color: theme.ink, fontSize: 16, fontWeight: "700" },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  });
}
