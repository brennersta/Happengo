import { createElement } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import Head from "expo-router/head";
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import { fetchClient } from "@/api/client";
import { myProfileQuery } from "@/auth/myProfileQuery";
import { useSignedIn } from "@/auth/useSignedIn";
import { EventCoverImage } from "@/events/EventCoverImage";
import { MapPopup } from "@/navigation/MapPopup";
import { useScreenActive } from "@/navigation/useScreenActive";
import { ProfileAvatar, VerificationBadge } from "@/profiles/ProfileIdentity";
import { linkIcon } from "@/profiles/linkIcon";
import { VerificationPanel } from "@/profiles/VerificationPanel";
import { ReportAction } from "@/reports/ReportAction";
import { useTheme } from "@/theme/ThemeProvider";

export default function PublicProfileScreen() {
  const { id, fromEvent, shareToken } = useLocalSearchParams<{ id: string; fromEvent?: string; shareToken?: string }>();
  const active = useScreenActive((path) => path.startsWith("/users/"));
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const session = useSignedIn();
  const viewer = useQuery({ ...myProfileQuery, enabled: active && session.data === true });
  const profile = useQuery({
    queryKey: ["public-profile", id, session.data === true ? viewer.data?.id ?? null : null],
    enabled: Boolean(id) && active && !session.isPending && (session.data !== true || !viewer.isPending),
    queryFn: async () => {
      const { data } = await fetchClient.GET("/v1/users/{id}", { params: { path: { id } } });
      if (!data) throw new Error("profile-unavailable");
      return data;
    },
  });
  if (!active) return null;

  const item = profile.data;
  const name = item?.displayName || t("comments.guest");
  const body = { color: theme.ink, fontSize: 16 } as const;
  const title = { color: theme.ink, fontSize: 22, fontWeight: "700" } as const;
  return <MapPopup dialog="detail" reserveTabSpace={false}>
    {Platform.OS === "web" && <Head>
      <title>{t("publicProfile.title", { name })}</title>
      {!item?.verification && <meta name="robots" content="noindex" />}
    </Head>}
    <ScrollView contentContainerStyle={{ padding: 18, gap: 16, width: "100%", maxWidth: 720, alignSelf: "center" }}>
      {profile.isPending ? <View accessibilityLabel={t("publicProfile.loading")}><ActivityIndicator /></View>
        : !item ? <Text style={body} accessibilityRole="alert">{t("publicProfile.unavailable")}</Text> : <>
          <ProfileAvatar name={name} url={item.avatarLargeUrl ?? item.avatarUrl} size={96} />
          <Text style={title}>{name}</Text>
          <VerificationBadge verification={item.verification} />
          {item.category ? <Text style={body}>{t(`publicProfile.categories.${item.category}`)}</Text> : null}
          {item.bio ? <Text style={body}>{item.bio}</Text> : null}
          {item.publicAddress ? <Text style={body}>{item.publicAddress}</Text> : null}
          {[...new Set([item.websiteUrl, ...(item.links ?? [])].filter((link): link is string => Boolean(link)))].map((link) =>
            <ExternalProfileLink key={link} link={link} />)}
          <Text style={title}>{t("publicProfile.upcoming")}</Text>
          {item.upcomingEvents.length === 0 && <Text style={body}>{t("publicProfile.empty")}</Text>}
          {item.upcomingEvents.map((event) => <Pressable key={event.id} accessibilityRole="link"
            style={{ minHeight: 44, padding: 12, gap: 8, backgroundColor: theme.surface, borderRadius: 12 }}
            onPress={() => router.push({ pathname: "/events/[id]", params: { id: event.id } })}>
            {event.coverPhotoUrl && <View style={{ height: 100, borderRadius: 8, overflow: "hidden" }}><EventCoverImage uri={event.coverPhotoUrl} /></View>}
            <Text style={body}>{event.title}</Text>
          </Pressable>)}
          {fromEvent && <ReportAction targetType="user" targetId={id} signedIn={session.data === true} isOwn={item.isSelf}
            contextEventId={fromEvent} shareToken={shareToken} variant="link" label={t("publicProfile.report")} />}
          {item.canModerate && <VerificationPanel key={item.verification?.label ?? "unverified"} id={id} verification={item.verification} />}
        </>}
    </ScrollView>
  </MapPopup>;
}


function ExternalProfileLink({ link }: { link: string }) {
  const theme = useTheme();
  const url = new URL(link);
  const label = <><Ionicons name={linkIcon(url.hostname)} size={18} color={theme.primaryText} /><Text style={{ color: theme.primaryText, fontSize: 16, flexShrink: 1 }}>{url.hostname}</Text></>;
  const style = { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 } as const;
  if (Platform.OS === "web") {
    return createElement("a", { href: link, target: "_blank", rel: "noopener noreferrer nofollow ugc",
      style: { ...style, display: "flex", textDecoration: "none" } }, label);
  }
  return <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(link)} style={style}>{label}</Pressable>;
}
