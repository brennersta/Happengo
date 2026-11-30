import { createElement, useRef, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useScreenActive } from "@/navigation/useScreenActive";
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
import { eventDateTimeFields, localDateTimeToIso, localTimeZone, validateCreateEventForm, type CreateEventFormValues } from "@/events/createEventForm";
import { calendarDaysBetween, defaultEventSchedule, followStartDate, formatDisplayDate, parseDisplayDate } from "@/events/eventSchedule";
import { uniqueFriendTags } from "@/friends/friendTags";
import type { components } from "@happengo/api-client";
import { EVENT_TAGS, type EventTag } from "@/map/markerStyle";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import { wideLayoutWidth, type Palette } from "@/theme/theme";
import { MapPopup, usePopupSheet } from "@/navigation/MapPopup";
import { Chip, GradientButton, GradientHeader } from "@/theme/ui";

type Visibility = components["schemas"]["EventVisibility"];
type ApprovalMode = components["schemas"]["ApprovalMode"];

export default function CreateEventScreen() {
  const { t } = useTranslation();
  const active = useScreenActive((path) => path === "/events/create");
  if (!active) return null;
  return (
    <MapPopup>
      <CreateSignInGate message={t("createEvent.signInRequired")}>
        <CreateEventContent />
      </CreateSignInGate>
    </MapPopup>
  );
}

function CreateEventContent() {
  const { t } = useTranslation();
  const { id: eventId } = useLocalSearchParams<{ id?: string }>();
  const editEventQuery = useQuery({
    queryKey: ["event", eventId],
    enabled: Boolean(eventId),
    queryFn: async () => {
      const { data, error, response } = await fetchClient.GET("/v1/events/{id}", { params: { path: { id: eventId! } } });
      if (error || !data) throw new Error(response.statusText || t("eventDetail.notFound"));
      return data;
    },
  });

  if (eventId && editEventQuery.isLoading) return <EditEventStatus message={t("createEvent.loadingEvent")} />;
  if (eventId && (editEventQuery.isError || !editEventQuery.data)) return <EditEventStatus message={t("eventDetail.notFound")} />;
  const event = eventId ? editEventQuery.data : null;
  if (event && (!eventDateTimeFields(event.startAt, event.timeZoneId) || !eventDateTimeFields(event.endAt, event.timeZoneId))) {
    return <EditEventStatus message={t("createEvent.createError")} />;
  }
  return <CreateEventForm key={event?.id ?? "new-event"} event={event ?? null} />;
}

function EditEventStatus({ message }: { message: string }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const sheet = usePopupSheet();
  return (
    <View style={styles.fill}>
      <View style={styles.statusContent}>
        {sheet ? null : (
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
            <Text style={styles.backText}>‹ {t("eventDetail.back")}</Text>
          </Pressable>
        )}
        <Text accessibilityRole="alert" style={styles.helper}>{message}</Text>
      </View>
    </View>
  );
}

function CreateEventForm({ event }: { event: components["schemas"]["EventResponse"] | null }) {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const sheet = usePopupSheet();
  const editing = event !== null;
  const eventId = event?.id;
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const wide = width >= wideLayoutWidth;
  const created = defaultEventSchedule();
  const start = event ? eventDateTimeFields(event.startAt, event.timeZoneId) ?? { date: created.startDate, time: created.startTime } : { date: created.startDate, time: created.startTime };
  const end = event ? eventDateTimeFields(event.endAt, event.timeZoneId) ?? { date: created.endDate, time: created.endTime } : { date: created.endDate, time: created.endTime };
  const [title, setTitle] = useState(event?.title ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [startDate, setStartDate] = useState(start.date);
  const [startTime, setStartTime] = useState(start.time);
  const [endDate, setEndDate] = useState(end.date);
  const [endTime, setEndTime] = useState(end.time);
  const [endDateTouched, setEndDateTouched] = useState(event !== null);
  const [endDayOffset] = useState(() => calendarDaysBetween(start.date, end.date) ?? 0);
  const [timeZoneId] = useState(() => event?.timeZoneId ?? localTimeZone());
  const [address, setAddress] = useState(event?.address ?? "");
  const [skipAddressSearch, setSkipAddressSearch] = useState<string | null>(null);
  const [location, setLocation] = useState<LngLat | null>(event ? { longitude: event.longitude, latitude: event.latitude } : null);
  const [focus, setFocus] = useState<MapFocus | null>(event ? { longitude: event.longitude, latitude: event.latitude, key: 0 } : null);
  const [locatingLocation, setLocatingLocation] = useState(false);
  const [locationNotice, setLocationNotice] = useState<"denied" | "resolving" | null>(null);
  const locationSequence = useRef(0);
  const [visibility, setVisibility] = useState<Visibility>(event?.visibility ?? "public");
  const [approvalMode, setApprovalMode] = useState<ApprovalMode>(event?.approvalMode ?? "open");
  const [tags, setTags] = useState<EventTag[]>((event?.tags ?? []) as EventTag[]);
  const [invitedFriendTags, setInvitedFriendTags] = useState<string[]>(event?.invitedFriendTags ?? []);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<"signInRequired" | "createError" | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const isDemo = mocksEnabled();
  const friendsQuery = useQuery({
    queryKey: ["friends"],
    queryFn: async () => {
      const { data, error } = await fetchClient.GET("/v1/friends");
      if (error || !data) throw new Error(t("friends.loadError"));
      return data;
    },
  });
  const friendTags = uniqueFriendTags(friendsQuery.data ?? []);

  async function chooseMapLocation(next: LngLat) {
    const sequence = ++locationSequence.current;
    setLocation(next);
    setAddress("");
    setFocus({ ...next, key: Date.now() });
    setLocationNotice("resolving");
    try {
      const label = await reverseGeocode({ latitude: next.latitude, longitude: next.longitude, locale: i18n.language });
      if (locationSequence.current !== sequence) return;
      const addressLabel = label ?? `${next.latitude.toFixed(5)}, ${next.longitude.toFixed(5)}`;
      setAddress(addressLabel);
      setSkipAddressSearch(addressLabel);
    } finally {
      if (locationSequence.current === sequence) setLocationNotice(null);
    }
  }

  async function locateDevice() {
    setLocatingLocation(true);
    setLocationNotice(null);
    try {
      const current = await requestDeviceLocation();
      if (!current) {
        setLocationNotice("denied");
        return;
      }
      await chooseMapLocation(current);
    } catch {
      setLocationNotice("denied");
    } finally {
      setLocatingLocation(false);
    }
  }

  function changeStartDate(next: string) {
    setStartDate(next);
    if (endDateTouched) return;
    const followed = followStartDate(next, endDayOffset);
    if (followed) setEndDate(followed);
  }

  async function submit() {
    setValidationError(null);
    setSubmitError(null);
    if (!location) {
      setValidationError("location");
      return;
    }
    const values: CreateEventFormValues = {
      title, description, startDate, startTime, endDate, endTime, timeZoneId, address, location, visibility, approvalMode, tags,
      invitedFriendTags: visibility === "friends_only" ? invitedFriendTags : undefined,
    };
    const result = validateCreateEventForm(values);
    if (!result.ok) {
      setValidationError(result.error);
      return;
    }
    const accessToken = await auth.getAccessToken().catch(() => null);
    if (!accessToken && !isDemo) {
      setSubmitError("signInRequired");
      return;
    }
    setSubmitting(true);
    try {
      const { data, error, response } = editing
        ? await fetchClient.PATCH("/v1/events/{eventId}", {
          params: { path: { eventId: eventId! } },
          body: {
            title: result.request.title,
            description: result.request.description,
            startAt: result.request.startAt,
            endAt: result.request.endAt,
            timeZoneId: result.request.timeZoneId,
            address: result.request.address,
            longitude: result.request.longitude,
            latitude: result.request.latitude,
            tags: result.request.tags,
            ...(result.request.invitedFriendTags !== undefined ? { invitedFriendTags: result.request.invitedFriendTags } : {}),
          },
        })
        : await fetchClient.POST("/v1/events", { body: result.request });
      if (response.status === 401 && !isDemo) return;
      if (error || !data) {
        setSubmitError("createError");
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["discover-events"] });
      await queryClient.invalidateQueries({ queryKey: ["my-events"] });
      router.replace({ pathname: "/events/[id]", params: { id: data.id } });
    } catch {
      setSubmitError("createError");
    } finally {
      setSubmitting(false);
    }
  }

  const startInstant = localDateTimeToIso(startDate, startTime, timeZoneId);
  const endInstant = localDateTimeToIso(endDate, endTime, timeZoneId);
  const scheduleError = startInstant && endInstant && Date.parse(endInstant) <= Date.parse(startInstant) ? "end" : null;
  const validated = validateCreateEventForm({
    title,
    description,
    startDate,
    startTime,
    endDate,
    endTime,
    timeZoneId,
    address,
    location: location ?? { longitude: Number.NaN, latitude: Number.NaN },
    visibility,
    approvalMode,
    tags,
    invitedFriendTags: visibility === "friends_only" ? invitedFriendTags : undefined,
  });
  const blocker = validated.ok ? null : validated.error;
  const submitLabel = t(editing ? "createEvent.saveChanges" : "createEvent.submit");
  const blockerText = blocker ? t(`createEvent.errors.${blocker}`) : null;

  return (
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {sheet ? null : (
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
            <Text style={styles.backText}>‹ {t("eventDetail.back")}</Text>
          </Pressable>
        )}
        <Text style={styles.heading}>{t(editing ? "createEvent.editHeading" : "createEvent.heading")}</Text>
        {isDemo ? <Text style={styles.demoNotice}>{t("createEvent.demoNotice")}</Text> : null}
        <View style={[styles.columns, wide && styles.columnsWide]}>
          <View style={[styles.card, wide && styles.cardSide]}>
            <Field label={t("createEvent.titleLabel")} value={title} onChangeText={setTitle} maxLength={200} />
            <Field label={t("createEvent.descriptionLabel")} value={description} onChangeText={setDescription} multiline maxLength={4000} />
            <Text style={styles.label}>{t("createEvent.when")}</Text>
            <View style={styles.whenGrid}>
              <DateTimeField label={t("createEvent.startDate")} mode="date" value={startDate} onChange={changeStartDate} />
              <DateTimeField label={t("createEvent.startTime")} mode="time" value={startTime} onChange={setStartTime} />
              <DateTimeField
                label={t("createEvent.endDate")}
                mode="date"
                value={endDate}
                onChange={(next) => {
                  setEndDateTouched(true);
                  setEndDate(next);
                }}
              />
              <DateTimeField label={t("createEvent.endTime")} mode="time" value={endTime} onChange={setEndTime} />
            </View>
            <Text style={styles.helper}>{t("createEvent.whenHelp")}</Text>
            {scheduleError ? <Text accessibilityRole="alert" style={styles.error}>{t("createEvent.errors.end")}</Text> : null}
            <Text style={styles.label}>{t("createEvent.tags")}</Text>
            <Text style={styles.helper}>{t("createEvent.tagsHelp")}</Text>
            <View style={styles.chips}>
              {EVENT_TAGS.map((tag) => {
                const selected = tags.includes(tag);
                const label = t(`tags.${tag}`);
                return (
                  <Chip
                    key={tag}
                    label={selected && tags[0] === tag ? `${label} · ${t("createEvent.mainType")}` : label}
                    selected={selected}
                    onPress={() => setTags((current) => selected ? current.filter((item) => item !== tag) : [...current, tag])}
                  />
                );
              })}
            </View>
            {validationError === "tags" ? <Text accessibilityRole="alert" style={styles.error}>{t("createEvent.errors.tags")}</Text> : null}
            {!editing ? <View style={styles.selects}>
              <SelectField
                label={t("createEvent.visibility")}
                selected={visibility}
                helper={t(`createEvent.visibilityHelp.${visibility}`)}
                options={[
                  ["public", t("createEvent.public")],
                  ["unlisted", t("createEvent.unlisted")],
                  ["friends_only", t("createEvent.friendsOnly")],
                ]}
                onChange={(value) => setVisibility(value as Visibility)}
              />
              <SelectField
                label={t("createEvent.approval")}
                selected={approvalMode}
                helper={t(`createEvent.approvalHelp.${approvalMode}`)}
                options={[
                  ["open", t("createEvent.open")],
                  ["approval", t("createEvent.approvalRequired")],
                ]}
                onChange={(value) => setApprovalMode(value as ApprovalMode)}
              />
            </View> : <Text style={styles.helper}>{t("createEvent.visibilityApprovalLocked")}</Text>}
            {visibility === "friends_only" ? (
              <View style={styles.inviteTags}>
                <Text style={styles.label}>{t("createEvent.inviteByTag")}</Text>
                <Text style={styles.helper}>{t("createEvent.inviteByTagHelp")}</Text>
                {friendTags.length === 0 ? <Text style={styles.helper}>{t("createEvent.noFriendTags")}</Text> : (
                  <View style={styles.chips}>
                    {friendTags.map((tag) => {
                      const selected = invitedFriendTags.includes(tag);
                      return (
                        <Chip
                          key={tag}
                          label={tag}
                          selected={selected}
                          onPress={() => setInvitedFriendTags((current) => selected ? current.filter((item) => item !== tag) : [...current, tag])}
                        />
                      );
                    })}
                  </View>
                )}
              </View>
            ) : null}
          </View>
          <View style={[styles.card, wide && styles.cardSide]}>
            <GradientHeader>
              <Text style={styles.locationTitle}>{t("createEvent.locationTitle")}</Text>
              <Text style={styles.locationHelp}>{t("createEvent.locationTap")}</Text>
            </GradientHeader>
            <View style={styles.locationBody}>
              <AddressSearch
                center={location ?? TALLINN}
                value={address}
                skipSearchValue={skipAddressSearch ?? undefined}
                onChangeText={(value) => {
                  locationSequence.current++;
                  setLocationNotice(null);
                  setAddress(value);
                  setSkipAddressSearch(null);
                  setLocation(null);
                }}
                onSelect={(place) => {
                  locationSequence.current++;
                  setAddress(place.label);
                  setSkipAddressSearch(place.label);
                  const next = { longitude: place.longitude, latitude: place.latitude };
                  setLocation(next);
                  setFocus({ ...next, key: Date.now() });
                  setLocationNotice(null);
                }}
              />
              <Pressable accessibilityRole="button" disabled={locatingLocation} onPress={() => void locateDevice()} style={styles.locationButton}>
                <Text style={styles.locationButtonText}>{locatingLocation ? t("createEvent.locating") : t("createEvent.useCurrentLocation")}</Text>
              </Pressable>
              {locationNotice ? <Text accessibilityLiveRegion="polite" style={locationNotice === "denied" ? styles.locationNoticeError : styles.helper}>{t(`createEvent.locationStatus.${locationNotice}`)}</Text> : null}
              <View style={styles.map}>
                <Map
                  center={TALLINN}
                  zoom={11}
                  focus={focus}
                  styleUrl={mapStyleUrl()}
                  markers={location ? [{ id: "draft-location", title: address || t("createEvent.location"), coordinate: location }] : []}
                  onMapPress={(next) => void chooseMapLocation(next)}
                />
              </View>
            </View>
          </View>
        </View>
      </ScrollView>
      <View style={styles.footer}>
        {blockerText ? <Text accessibilityRole="alert" style={styles.footerReason}>{blockerText}</Text> : null}
        {submitError ? <Text accessibilityRole="alert" style={styles.error}>{t(`createEvent.${submitError}`)}</Text> : null}
        {submitError === "signInRequired" ? <SignInButton onSignedIn={() => setSubmitError(null)} /> : null}
        <GradientButton
          label={submitLabel}
          onPress={() => void submit()}
          busy={submitting}
          disabled={Boolean(blocker) || submitting}
          accessibilityLabel={blockerText ? `${submitLabel}. ${blockerText}` : submitLabel}
          accessibilityState={{ disabled: Boolean(blocker) || submitting }}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

function Field(props: { label: string; value: string; onChangeText: (value: string) => void; multiline?: boolean; maxLength?: number }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput
        accessibilityLabel={props.label}
        value={props.value}
        onChangeText={props.onChangeText}
        multiline={props.multiline}
        maxLength={props.maxLength}
        placeholderTextColor={theme.muted}
        selectionColor={theme.primary}
        style={[styles.input, props.multiline && styles.multiline]}
      />
    </View>
  );
}

function DateTimeField({ label, mode, value, onChange }: {
  label: string;
  mode: "date" | "time";
  value: string;
  onChange: (value: string) => void;
}) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const display = mode === "date" ? formatDisplayDate(value) : value;
  const [draft, setDraft] = useState(display);
  const [focused, setFocused] = useState(false);
  const shown = focused ? draft : display;
  return (
    <View style={styles.whenCell}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.pickerHost}>
        {Platform.OS === "web" ? (
          <>
            <Text style={styles.inputText}>{display}</Text>
            {createElement("input", {
              type: mode === "date" ? "date" : "time",
              value,
              "aria-label": label,
              step: mode === "time" ? 60 : undefined,
              onChange: (event: { currentTarget: { value: string } }) => {
                const next = event.currentTarget.value;
                if (next) onChange(next);
              },
              style: {
                position: "absolute",
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                width: "100%",
                height: "100%",
                opacity: 0,
                fontSize: 16,
                cursor: "pointer",
              },
            })}
          </>
        ) : (
          <TextInput
            accessibilityLabel={label}
            value={shown}
            keyboardType={mode === "time" ? "numbers-and-punctuation" : "default"}
            placeholder={mode === "date" ? "dd/mm/yyyy" : "HH:mm"}
            placeholderTextColor={theme.muted}
            onFocus={() => {
              setDraft(display);
              setFocused(true);
            }}
            onBlur={() => setFocused(false)}
            onChangeText={(text) => {
              setDraft(text);
              const next = mode === "date" ? parseDisplayDate(text) : (/^([01]\d|2[0-3]):[0-5]\d$/.test(text) ? text : null);
              if (next) onChange(next);
            }}
            style={styles.nativeEntry}
          />
        )}
      </View>
    </View>
  );
}

function SelectField({ label, selected, helper, options, onChange }: {
  label: string;
  selected: string;
  helper: string;
  options: [string, string][];
  onChange: (value: string) => void;
}) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);
  const current = options.find(([id]) => id === selected)?.[1] ?? selected;
  return (
    <View style={styles.selectField}>
      <Text style={styles.label}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} onPress={() => setOpen(true)} style={[styles.pickerHost, styles.selectInput]}>
        <Text style={styles.inputText}>{current}</Text>
        <Ionicons name="chevron-down" size={16} color={theme.muted} />
      </Pressable>
      {open ? (
        <Modal transparent visible onRequestClose={() => setOpen(false)}>
          <View style={styles.choiceBackdrop}>
            <Pressable accessible={false} onPress={() => setOpen(false)} style={StyleSheet.absoluteFill} />
            <View style={styles.optionsMenu} accessibilityViewIsModal>
              <Text accessibilityRole="header" style={styles.choiceHeading}>{label}</Text>
              {options.map(([id, text]) => (
                <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: id === selected }} onPress={() => { onChange(id); setOpen(false); }} style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}>
                  <Text style={styles.inputText}>{text}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </Modal>
      ) : null}
      <Text style={styles.helper}>{helper}</Text>
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    inviteTags: { gap: 8 },
    fill: { flex: 1, minHeight: 0, backgroundColor: "transparent" },
    content: { padding: 20, paddingBottom: 16, gap: 14, width: "100%", maxWidth: 1100, alignSelf: "center" },
    statusContent: { padding: 20, gap: 16 },
    back: { alignSelf: "flex-start" },
    backText: { color: theme.primaryText, fontSize: 15, fontWeight: "700" },
    heading: { color: theme.primaryText, fontSize: 32, fontWeight: "800" },
    demoNotice: { color: theme.warning, backgroundColor: theme.warningSubtle, borderRadius: 10, padding: 12, fontSize: 13 },
    columns: { gap: 16 },
    columnsWide: { flexDirection: "row", alignItems: "flex-start" },
    selects: { gap: 12 },
    card: { alignSelf: "stretch", backgroundColor: theme.surface, borderRadius: 18, padding: 16, gap: 8, ...theme.shadow },
    cardSide: { flex: 1, minWidth: 0 },
    field: { gap: 6 },
    whenGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    whenCell: { flexGrow: 1, flexBasis: 140, minWidth: 140, gap: 6 },
    pickerHost: { position: "relative", minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface, paddingHorizontal: 12, justifyContent: "center" },
    nativeEntry: { minHeight: 44, color: theme.ink, fontSize: 16, paddingVertical: 8 },
    selectField: { gap: 6, alignSelf: "stretch" },
    footer: { flexShrink: 0, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.line, backgroundColor: theme.surface, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, gap: 8 },
    footerReason: { color: theme.muted, fontSize: 13 },
    label: { color: theme.ink, fontSize: 13, fontWeight: "700" },
    helper: { color: theme.muted, fontSize: 12 },
    input: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface, paddingHorizontal: 12, justifyContent: "center", color: theme.ink, fontSize: 16 },
    inputText: { color: theme.ink, fontSize: 15 },
    selectInput: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    choiceBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: theme.scrim },
    optionsMenu: { width: "100%", padding: 12, paddingBottom: 28, borderTopLeftRadius: 18, borderTopRightRadius: 18, backgroundColor: theme.surface, ...theme.shadow },
    choiceHeading: { color: theme.ink, fontSize: 16, fontWeight: "700", padding: 12 },
    option: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12, backgroundColor: theme.surface },
    optionPressed: { backgroundColor: theme.chip },
    multiline: { minHeight: 90, textAlignVertical: "top", paddingTop: 10 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    locationTitle: { color: theme.onPrimary, fontSize: 18, fontWeight: "700" },
    locationHelp: { color: theme.onPrimary, fontSize: 13, marginTop: 4 },
    locationBody: { gap: 12, marginTop: 12 },
    locationButton: { alignSelf: "flex-start", minHeight: 40, justifyContent: "center", paddingHorizontal: 13, borderRadius: 20, backgroundColor: theme.primarySubtle, borderWidth: 1, borderColor: theme.line },
    locationButtonText: { color: theme.primaryText, fontSize: 13, fontWeight: "700" },
    locationNoticeError: { color: theme.danger, fontSize: 12 },
    map: { height: 280, borderRadius: 14, overflow: "hidden" },
    error: { color: theme.danger, backgroundColor: theme.dangerSubtle, borderRadius: 8, padding: 10, fontSize: 13 },
  });
}
