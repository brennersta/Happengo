import { SuspendedBanner, useSuspension } from "@/auth/SuspendedBanner";
import { problemCode, problemMessageKey } from "@/api/problemCopy";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useScreenActive } from "@/navigation/useScreenActive";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { auth } from "@/auth";
import { CreateSignInGate } from "@/auth/CreateSignInGate";
import { SignInButton } from "@/auth/SignInButton";
import { fetchClient } from "@/api/client";
import { mocksEnabled } from "@/mocks/config";
import { AddressSearch } from "@/geocoding/AddressSearch";
import { reverseGeocode } from "@/geocoding/photon";
import { Map } from "@/map/Map";
import { mapStyleUrl, TALLINN } from "@/map/config";
import { requestDeviceLocation } from "@/map/deviceLocation";
import type { LngLat, MapFocus } from "@/map/types";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { MapPopup, usePopupSheet } from "@/navigation/MapPopup";
import { GradientButton } from "@/theme/ui";
import type { components } from "@happengo/api-client";

type Category = components["schemas"]["IncidentCategory"];
const categories: Category[] = ["fire", "traffic_collision", "other"];

export default function CreateIncidentScreen() {
  const { t } = useTranslation();
  const active = useScreenActive((path) => path === "/incidents/create");
  if (!active) return null;
  return (
    <MapPopup reserveTabSpace={false}>
      <CreateSignInGate message={t("incidents.errors.signIn")}>
        <CreateIncidentForm />
      </CreateSignInGate>
    </MapPopup>
  );
}

function CreateIncidentForm() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const sheet = usePopupSheet();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [category, setCategory] = useState<Category>("fire");
  const [description, setDescription] = useState("");
  const [address, setAddress] = useState("");
  const [skipAddressSearch, setSkipAddressSearch] = useState<string | null>(null);
  const [location, setLocation] = useState<LngLat | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [error, setError] = useState<"description" | "location" | "locationPermission" | "signIn" | "limit" | "save" | null>(null);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const selectionSequence = useRef(0);
  const demo = mocksEnabled();

  async function chooseMapLocation(next: LngLat) {
    const sequence = ++selectionSequence.current;
    setLocation(next);
    setAddress("");
    setFocus({ ...next, key: Date.now() });
    setError(null);
    setResolvingAddress(true);
    try {
      const label = await reverseGeocode({ latitude: next.latitude, longitude: next.longitude, locale: i18n.language });
      if (selectionSequence.current !== sequence) return;
      const addressLabel = label ?? `${next.latitude.toFixed(5)}, ${next.longitude.toFixed(5)}`;
      setAddress(addressLabel);
      setSkipAddressSearch(addressLabel);
    } finally {
      if (selectionSequence.current === sequence) setResolvingAddress(false);
    }
  }

  async function locateMe() {
    setLocating(true);
    setError(null);
    try {
      const current = await requestDeviceLocation();
      if (!current) {
        setError("locationPermission");
        return;
      }
      await chooseMapLocation(current);
    } catch {
      setError("locationPermission");
    } finally {
      setLocating(false);
    }
  }

  const suspension = useSuspension();
  const [apiError, setApiError] = useState<string>();

  async function submit() {
    setError(null);
    setApiError(undefined);
    const cleanDescription = description.trim();
    if (!cleanDescription || cleanDescription.length > 500) { setError("description"); return; }
    if (!location || !address.trim()) { setError("location"); return; }
    const token = await auth.getAccessToken().catch(() => null);
    if (!token && !demo) { setError("signIn"); return; }
    setSaving(true);
    try {
      const result = await fetchClient.POST("/v1/incidents", { body: {
        category,
        description: cleanDescription,
        address: address.trim(),
        longitude: location.longitude,
        latitude: location.latitude,
      } });
      if (result.response.status === 401 && !demo) return;
      if (result.error || !result.data) {
        if (problemCode(result.error, "") === "account_suspended") setApiError("account_suspended");
        else setError(result.response.status === 429 ? "limit" : "save");
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["discover-incidents"] });
      router.replace({ pathname: "/incidents/[id]" as never, params: { id: result.data.id } });
    } catch {
      setError("save");
    } finally {
      setSaving(false);
    }
  }

  return <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {sheet ? null : <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={styles.back}>‹ {t("eventDetail.back")}</Text></Pressable>}
      <Text style={styles.heading}>{t("incidents.createTitle")}</Text>
      {demo ? <Text style={styles.demo}>{t("createEvent.demoNotice")}</Text> : null}
      <View style={styles.card}>
        <Text style={styles.label}>{t("incidents.category")}</Text>
        <View style={styles.row}>{categories.map((item) => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: category === item }} onPress={() => setCategory(item)} style={[styles.category, category === item && styles.categorySelected]}>
          <Text style={[styles.categoryText, category === item && styles.categoryTextSelected]}>{t(`incidents.categories.${item}`)}</Text>
        </Pressable>)}</View>
        <Text style={styles.label}>{t("incidents.description")}</Text>
        <TextInput accessibilityLabel={t("incidents.description")} value={description} onChangeText={setDescription} maxLength={500} multiline placeholder={t("incidents.descriptionPlaceholder")} style={[styles.input, styles.multiline]} />
        {description.length >= 450 ? <Text style={styles.helper}>{t("incidents.descriptionCount", { count: description.length })}</Text> : null}
        <Text style={styles.label}>{t("incidents.location")}</Text>
        <AddressSearch center={location ?? TALLINN} value={address} skipSearchValue={skipAddressSearch ?? undefined} onChangeText={(value) => {
          selectionSequence.current++;
          setResolvingAddress(false);
          setAddress(value);
          setSkipAddressSearch(null);
          setLocation(null);
        }} onSelect={(place) => {
          setAddress(place.label);
          setSkipAddressSearch(place.label);
          const next = { longitude: place.longitude, latitude: place.latitude };
          setLocation(next);
          setFocus({ ...next, key: Date.now() });
          setError(null);
        }} />
        <Pressable accessibilityRole="button" disabled={locating || resolvingAddress} onPress={() => void locateMe()} style={styles.locateButton}>
          {locating ? <Ionicons name="locate" size={17} color={theme.primaryText} /> : <Ionicons name="locate-outline" size={17} color={theme.primaryText} />}
          <Text style={styles.locateText}>{locating ? t("incidents.locating") : t("incidents.useCurrentLocation")}</Text>
        </Pressable>
        {resolvingAddress ? <Text style={styles.helper}>{t("incidents.resolvingAddress")}</Text> : null}
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: mapOpen }} aria-expanded={mapOpen}
          onPress={() => setMapOpen((open) => !open)} style={styles.locateButton}>
          <Ionicons name={mapOpen ? "chevron-up" : "chevron-down"} size={17} color={theme.primaryText} />
          <Text style={styles.locateText}>{t("incidents.adjustMapPin")}</Text>
        </Pressable>
        {mapOpen ? <>
          <Text style={styles.helper}>{t("incidents.mapHelp")}</Text>
          <View testID="incident-create-map" style={styles.map}><Map center={TALLINN} zoom={11} styleUrl={mapStyleUrl()} focus={focus} markers={location ? [{ id: "incident-draft", title: t(`incidents.categories.${category}`), coordinate: location, kind: "incident", incidentCategory: category }] : []} onMapPress={(next) => void chooseMapLocation(next)} /></View>
        </> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{t(`incidents.errors.${error}`)}</Text> : null}
        {error === "signIn" ? <SignInButton onSignedIn={() => setError(null)} /> : null}
        <SuspendedBanner suspension={suspension} />
        {apiError ? <Text accessibilityRole="alert" style={styles.error}>{t(problemMessageKey(apiError, "incidents.save"))}</Text> : null}
        <GradientButton label={t("incidents.submit")} busy={saving || resolvingAddress} disabled={saving || resolvingAddress || Boolean(suspension)} onPress={() => void submit()} />
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: "transparent" },
    content: { padding: 20, gap: 14, width: "100%", maxWidth: 900, alignSelf: "center", paddingBottom: 40 },
    back: { color: theme.primaryText, fontSize: 15, fontWeight: "700" },
    heading: { color: theme.ink, fontSize: 28, fontWeight: "800" },
    demo: { color: theme.warning, backgroundColor: theme.warningSubtle, borderRadius: 10, padding: 12, fontSize: 14, lineHeight: 20 },
    card: { backgroundColor: theme.surface, borderRadius: 18, padding: 16, gap: 10, ...theme.shadow },
    label: { color: theme.ink, fontSize: 14, fontWeight: "700" },
    row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    category: { borderWidth: 1, borderColor: theme.incidentLine, backgroundColor: theme.incidentSubtle, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18 },
    categorySelected: { backgroundColor: theme.incident, borderColor: theme.incident },
    categoryText: { color: theme.incidentText, fontWeight: "700" },
    categoryTextSelected: { color: theme.onIncident },
    input: { borderWidth: 1, borderColor: theme.line, borderRadius: 10, padding: 12, color: theme.ink, backgroundColor: theme.surface, fontSize: 16 },
    multiline: { minHeight: 100, textAlignVertical: "top" },
    helper: { color: theme.muted, fontSize: 14, lineHeight: 20 },
    map: { height: 300, overflow: "hidden", borderRadius: 14 },
    locateButton: { alignSelf: "flex-start", minHeight: 40, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 13, borderRadius: 20, backgroundColor: theme.primarySubtle, borderWidth: 1, borderColor: theme.line },
    locateText: { color: theme.primaryText, fontSize: 14, lineHeight: 20, fontWeight: "700" },
    error: { color: theme.danger, backgroundColor: theme.dangerSubtle, borderRadius: 8, padding: 10, fontSize: 14, lineHeight: 20 },
  });
}
