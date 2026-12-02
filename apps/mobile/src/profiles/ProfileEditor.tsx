import { RequestVerification } from "@/verification/VerificationRequests";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Platform, Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { fetchClient } from "@/api/client";
import { problemCode, problemMessageKey } from "@/api/problemCopy";
import { pickEventPhotos } from "@/events/coverPhoto";
import { useTheme } from "@/theme/ThemeProvider";
import { GradientButton } from "@/theme/ui";
import { ProfileAvatar, VerificationBadge } from "./ProfileIdentity";

const categories = ["restaurant", "bar", "cafe", "club", "venue", "shop", "culture", "sports", "community", "education", "media", "other"] as const;
type Profile = {
  id: string;
  displayName?: string | null;
  avatarUrl?: string | null;
  verification?: { label: string } | null;
  isSuspended: boolean;
  bio?: string | null;
  category?: string | null;
  websiteUrl?: string | null;
  links?: string[] | null;
  publicAddress?: string | null;
};

export function ProfileEditor({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useQueryClient();
  const refresh = async () => {
    await Promise.all(["my-profile", "public-profile", "event", "event-comments", "friends", "moderation-queue"]
      .map((key) => client.invalidateQueries({ queryKey: [key] })));
  };
  const mutation = useMutation({
    mutationFn: async (remove: boolean) => {
      if (remove) {
        const { response, error } = await fetchClient.DELETE("/v1/me/avatar");
        if (!response.ok) throw new Error(problemCode(error, "profile-photo"));
        return;
      }
      const [photo] = await pickEventPhotos(1, 1024);
      if (!photo) return;
      const { response, error } = await fetchClient.PUT("/v1/me/avatar", {
        body: { file: "avatar.jpg" },
        bodySerializer: () => {
          const form = new FormData();
          if (Platform.OS === "web") form.append("file", new Blob([photo.bytes], { type: "image/jpeg" }), "avatar.jpg");
          else form.append("file", { uri: photo.uri, type: "image/jpeg", name: "avatar.jpg" } as unknown as Blob);
          return form;
        },
      });
      if (!response.ok) throw new Error(problemCode(error, "profile-photo"));
    },
    onSuccess: refresh,
  });
  return <View style={{ gap: 8 }}>
    <ProfileAvatar name={profile.displayName} url={profile.avatarUrl} size={80} />
    <VerificationBadge verification={profile.verification} />
    <GradientButton label={t("publicProfile.changePhoto")} disabled={mutation.isPending || profile.isSuspended} onPress={() => mutation.mutate(false)} />
    {profile.avatarUrl && <GradientButton variant="tonal" label={t("publicProfile.removePhoto")} disabled={mutation.isPending} onPress={() => mutation.mutate(true)} />}
    {mutation.isError && <Text accessibilityRole="alert" style={{ color: theme.danger }}>{t(problemMessageKey(mutation.error.message, "publicProfile.error"))}</Text>}
    {profile.verification ? <AboutEditor profile={profile} onSaved={refresh} />
      : <RequestVerification suspended={profile.isSuspended} userId={profile.id} />}
  </View>;
}

function AboutEditor({ profile, onSaved }: { profile: Profile; onSaved: () => Promise<void> }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [bio, setBio] = useState(profile.bio ?? "");
  const [category, setCategory] = useState(profile.category ?? null);
  const [website, setWebsite] = useState(profile.websiteUrl ?? "");
  const [address, setAddress] = useState(profile.publicAddress ?? "");
  const [links, setLinks] = useState([0, 1, 2].map((index) => profile.links?.[index] ?? ""));
  const mutation = useMutation({
    mutationFn: async () => {
      const { response, error } = await fetchClient.PUT("/v1/me/profile-info", { body: {
        bio: bio.trim() || null, category, websiteUrl: website.trim() || null,
        links: links.map((value) => value.trim()).filter(Boolean), publicAddress: address.trim() || null,
      } });
      if (!response.ok) throw new Error(problemCode(error, "profile-info"));
    },
    onSuccess: onSaved,
  });
  const inputStyle = { color: theme.ink, fontSize: 16, minHeight: 44, padding: 10, borderWidth: 1, borderRadius: 10, borderColor: theme.line };
  return <View style={{ gap: 8 }}>
    <Text style={{ color: theme.ink, fontSize: 20, fontWeight: "700" }}>{t("publicProfile.about")}</Text>
    <TextInput multiline value={bio} onChangeText={setBio} maxLength={300} style={inputStyle}
      accessibilityLabel={t("publicProfile.bio")} placeholder={t("publicProfile.bio")} placeholderTextColor={theme.muted} />
    <View accessibilityRole="radiogroup" accessibilityLabel={t("publicProfile.category")} style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {categories.map((value) => <Pressable key={value} onPress={() => setCategory(category === value ? null : value)}
        accessibilityRole="radio" accessibilityState={{ checked: category === value }}
        style={{ minHeight: 44, padding: 8, justifyContent: "center", borderRadius: 8, backgroundColor: category === value ? theme.primarySubtle : theme.surfaceMuted }}>
        <Text style={{ color: theme.ink, fontSize: 14 }}>{t(`publicProfile.categories.${value}`)}</Text>
      </Pressable>)}
    </View>
    <TextInput value={website} onChangeText={setWebsite} maxLength={300} style={inputStyle} autoCapitalize="none" keyboardType="url"
      accessibilityLabel={t("publicProfile.website")} placeholder={t("publicProfile.website")} placeholderTextColor={theme.muted} />
    {links.map((value, index) => {
      const label = t("publicProfile.link", { number: index + 1 });
      return <TextInput key={index} value={value} onChangeText={(text) => setLinks((current) => current.map((entry, i) => i === index ? text : entry))}
        maxLength={300} style={inputStyle} autoCapitalize="none" keyboardType="url" accessibilityLabel={label} placeholder={label} placeholderTextColor={theme.muted} />;
    })}
    <TextInput value={address} onChangeText={setAddress} maxLength={200} style={inputStyle}
      accessibilityLabel={t("publicProfile.address")} placeholder={t("publicProfile.address")} placeholderTextColor={theme.muted} />
    <GradientButton label={t("profile.save")} disabled={profile.isSuspended || mutation.isPending} onPress={() => mutation.mutate()} />
    {mutation.isError && <Text accessibilityRole="alert" style={{ color: theme.danger }}>{t(problemMessageKey(mutation.error.message, "publicProfile.error"))}</Text>}
  </View>;
}
