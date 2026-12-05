import { Pressable, StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { samePlaceDotWindow } from "./samePlacePaging";

type PlacePage = { id: string; title?: string };

export function SamePlaceDots({ pages, current, onSelect, testID }: {
  pages: readonly PlacePage[];
  current: number;
  onSelect: (index: number) => void;
  testID: string;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View testID={testID} pointerEvents="box-none" style={styles.overlay}>
      <View style={styles.row}>
        {([-1, 1] as const).map((direction) => {
          const index = current + direction;
          return <Pressable key={direction} accessibilityRole="button"
            accessibilityLabel={t(direction < 0 ? "eventDetail.previousAtPlace" : "eventDetail.nextAtPlace")}
            disabled={!pages[index]} onPress={() => onSelect(index)}
            style={[styles.arrow, direction < 0 ? styles.previous : styles.next, !pages[index] && styles.disabled]}>
            <Ionicons name={direction < 0 ? "chevron-back" : "chevron-forward"} size={16} color={theme.ink} />
          </Pressable>;
        })}
        {samePlaceDotWindow(pages.length, current).map(({ index, small }) => {
          const page = pages[index]!;
          const position = index + 1;
          const total = pages.length;
          return <Pressable key={page.id} accessibilityRole="button"
            accessibilityLabel={page.title
              ? t("discover.samePlaceDot", { title: page.title, position, total })
              : t("eventDetail.placePosition", { position, total })}
            accessibilityState={{ selected: current === index }} style={styles.dotButton}
            onPress={() => onSelect(index)}>
            <View style={[styles.dot, small && styles.smallDot, current === index && styles.activeDot]} />
          </Pressable>;
        })}
      </View>
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    overlay: { position: "absolute", bottom: 6, left: 0, right: 0, alignItems: "center", zIndex: 2 },
    row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 36, borderRadius: 22, backgroundColor: theme.surfaceRaised },
    arrow: { position: "absolute", width: 36, height: 44, alignItems: "center", justifyContent: "center" },
    previous: { left: 0 },
    next: { right: 0 },
    disabled: { opacity: 0.3 },
    dotButton: { width: 26, height: 44, alignItems: "center", justifyContent: "center" },
    dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.ink, opacity: 0.35 },
    smallDot: { width: 5, height: 5 },
    activeDot: { opacity: 1 },
  });
}
