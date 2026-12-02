import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/theme/ThemeProvider";

export function EventViewCounts({ event }: {
  event: { previewOpenCount?: number | null; pageViewCount?: number | null };
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { previewOpenCount, pageViewCount } = event;
  if (previewOpenCount == null && pageViewCount == null) return null;
  const style = { color: theme.muted, fontSize: 14 } as const;
  return <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 4 }}>
    {previewOpenCount != null && <Text style={style}>{t("eventViews.preview", { count: previewOpenCount })}</Text>}
    {pageViewCount != null && <Text style={style}>{t("eventViews.page", { count: pageViewCount })}</Text>}
  </View>;
}
