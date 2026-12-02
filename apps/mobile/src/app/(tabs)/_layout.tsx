import { Tabs } from "expo-router";
import { useTranslation } from "react-i18next";

export default function TabLayout() {
  const { t } = useTranslation();
  return (
    <Tabs tabBar={() => null} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: "transparent" } }}>
      <Tabs.Screen name="index" options={{ title: t("tabs.discover") }} />
      <Tabs.Screen name="my-events" options={{ title: t("tabs.myEvents") }} />
      <Tabs.Screen name="friends" options={{ title: t("tabs.friends") }} />
      <Tabs.Screen name="profile" options={{ title: t("tabs.profile") }} />
      <Tabs.Screen name="../moderation" options={{ href: null }} />
      <Tabs.Screen name="../admin-stats" options={{ href: null }} />
    </Tabs>
  );
}
