import { myProfileQuery } from "@/auth/myProfileQuery";
import { useReduceMotion } from "@/theme/useReduceMotion";
import { useTitleExample } from "@/events/titleSuggestions";
import { parseEventExternalUrl } from "@/events/eventExternalUrl";
import { FullscreenDialog } from "@/navigation/FullscreenDialog";
import { useRef, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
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
import { updateSavedEventLists } from "@/events/updateSavedEventLists";
import { discoverMapStore } from "@/map/discoverMapStore";
import { DEFAULT_MAP_VIEW } from "@/map/mapView";
import { mapStyleUrl } from "@/map/config";
import { requestDeviceLocation } from "@/map/deviceLocation";
import type { LngLat, MapFocus } from "@/map/types";
import { eventDateTimeFields, localDateTimeToIso, localTimeZone, validateCreateEventForm, type CreateEventFormValues } from "@/events/createEventForm";
import { EventWhenFields } from "@/events/EventWhenFields";
import { calendarDaysBetween, defaultEventSchedule, followStartDate } from "@/events/eventSchedule";
import { draftFromSchedule, freshStartNow, newEventWhen, replaceEnd, replaceStart, selectDuration, selectScheduleLater, selectStartNow } from "@/events/whenPreset";
import { EventTimingChoices } from "@/events/EventTimingChoices";
import { EventPhotoPicker } from "@/events/EventPhotoPicker";
import { EventContentSwitches } from "@/events/EventContentSwitches";
import { useEventPhotoUploads, photoLimit } from "@/events/useEventPhotoUploads";
import { SuspendedBanner, useSuspension } from "@/auth/SuspendedBanner";
import { problemCode, problemMessageKey } from "@/api/problemCopy";
import { EventLanguageChoices } from "@/events/EventLanguageChoices";
import { uniqueFriendTags } from "@/friends/friendTags";
import type { components } from "@happengo/api-client";
import { EVENT_TAGS, type EventTag } from "@/map/markerStyle";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import { typography, type Palette } from "@/theme/theme";
import { desktopFormWidth } from "@/navigation/mapPopupLayout";
import { MapPopup, usePopupSheet } from "@/navigation/MapPopup";
import { Chip, GradientButton, GradientHeader } from "@/theme/ui";

type Visibility = components["schemas"]["EventVisibility"];
type ApprovalMode = components["schemas"]["ApprovalMode"];

export default function CreateEventScreen() {
  const { t } = useTranslation();
  const active = useScreenActive((path) => path === "/events/create");
  if (!active) return null;
  return (
    <MapPopup reserveTabSpace={false} dialog="form">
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

  const editingImport = editEventQuery.data?.imported === true;
  const profile = useQuery({ ...myProfileQuery, enabled: editingImport });
  if (eventId && (editEventQuery.isLoading || (editingImport && profile.isPending))) return <EditEventStatus message={t("createEvent.loadingEvent")} />;
  if (eventId && (editEventQuery.isError || !editEventQuery.data)) return <EditEventStatus message={t("eventDetail.notFound")} />;
  const event = eventId ? editEventQuery.data : null;
  if (event?.imported && !profile.data?.isModerator) return <EditEventStatus message={t("eventDetail.notFound")} />;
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
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const sheet = usePopupSheet();
  const editing = event !== null;
  const [tagsOpen, setTagsOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(editing);
  const eventId = event?.id;
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const wide = Platform.OS === "web" && width >= desktopFormWidth;
  const showTagOptions = wide || tagsOpen;
  const created = defaultEventSchedule();
  const initialStart = event ? eventDateTimeFields(event.startAt, event.timeZoneId) ?? { date: created.startDate, time: created.startTime } : { date: created.startDate, time: created.startTime };
  const initialEnd = event ? eventDateTimeFields(event.endAt, event.timeZoneId) ?? { date: created.endDate, time: created.endTime } : { date: created.endDate, time: created.endTime };
  const [title, setTitle] = useState(event?.title ?? "");
  const [titleFocused, setTitleFocused] = useState(false);
  const titleExample = useTitleExample(titleFocused, useReduceMotion(), title);
  const [description, setDescription] = useState(event?.description ?? "");
  const [externalUrl, setExternalUrl] = useState(event?.externalUrl ?? "");
  const [whenDraft, setWhenDraft] = useState(() => event ? draftFromSchedule({
    startDate: initialStart.date,
    startTime: initialStart.time,
    endDate: initialEnd.date,
    endTime: initialEnd.time,
  }) : newEventWhen());
  const [mapView] = useState(() => {
    const { currentView, view } = discoverMapStore.getSnapshot();
    return currentView ?? view ?? DEFAULT_MAP_VIEW;
  });
  const [endDateTouched, setEndDateTouched] = useState(event !== null);
  const [endDayOffset] = useState(() => calendarDaysBetween(initialStart.date, initialEnd.date) ?? 0);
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
  const [languages, setLanguages] = useState<string[]>(event?.languages ?? []);
  const [invitedFriendTags, setInvitedFriendTags] = useState<string[]>(event?.invitedFriendTags ?? []);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<"signInRequired" | "createError" | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const uploads = useEventPhotoUploads(undefined, eventId ?? null);
  const suspension = useSuspension();
  const [settings, setSettings] = useState({ photosEnabled: event?.photosEnabled ?? true, commentsEnabled: event?.commentsEnabled ?? true });
  const [chosenCover, setChosenCover] = useState<string | number>();
  const [languagesOpen, setLanguagesOpen] = useState(false);
  const [removedPhotos, setRemovedPhotos] = useState<Set<string>>(new Set());
  const [apiError, setApiError] = useState<string>();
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

  async function chooseMapLocation(next: LngLat, preserveAddress = false) {
    const sequence = ++locationSequence.current;
    setLocation(next);
    setFocus({ ...next, key: Date.now() });
    if (preserveAddress && address.trim()) {
      setLocationNotice(null);
      return;
    }
    setAddress("");
    setLocationNotice("resolving");
    try {
      const label = await reverseGeocode({ latitude: next.latitude, longitude: next.longitude, locale: i18n.language, includePostcode: true });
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
    setWhenDraft((current) => {
      const updated = replaceStart(current, { date: next, time: current.start.time });
      if (updated.duration != null || endDateTouched) return updated;
      const followed = followStartDate(next, endDayOffset);
      if (!followed) return updated;
      return { ...updated, end: { ...updated.end, date: followed } };
    });
  }

  function changeStartTime(next: string) {
    setWhenDraft((current) => replaceStart(current, { date: current.start.date, time: next }));
  }

  function changeEndDate(next: string) {
    setEndDateTouched(true);
    setWhenDraft((current) => replaceEnd(current, { date: next, time: current.end.time }));
  }

  function changeEndTime(next: string) {
    setWhenDraft((current) => replaceEnd(current, { date: current.end.date, time: next }));
  }

  async function submit() {
    setValidationError(null);
    setSubmitError(null);
    if (!location) {
      setValidationError("location");
      return;
    }
    const when = freshStartNow(whenDraft);
    const values: CreateEventFormValues = {
      title, description, externalUrl, startDate: when.start.date, startTime: when.start.time, endDate: when.end.date, endTime: when.end.time, timeZoneId, address, location, visibility, approvalMode, tags, languages,
      invitedFriendTags: visibility === "friends_only" ? invitedFriendTags : undefined,
    };
    const result = validateCreateEventForm(values, undefined, event?.imported === true);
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
      setApiError(undefined);
      const { data, error, response } = editing
        ? await fetchClient.PATCH("/v1/events/{eventId}", {
          params: { path: { eventId: eventId! } },
          body: {
            ...settings,
            title: result.request.title,
            description: result.request.description,
            externalUrl: result.request.externalUrl,
            startAt: result.request.startAt,
            endAt: result.request.endAt,
            timeZoneId: result.request.timeZoneId,
            address: result.request.address,
            longitude: result.request.longitude,
            latitude: result.request.latitude,
            tags: result.request.tags,
            languages: result.request.languages,
            ...(result.request.invitedFriendTags !== undefined ? { invitedFriendTags: result.request.invitedFriendTags } : {}),
          },
        })
        : await fetchClient.POST("/v1/events", { body: { ...result.request, ...settings } });
      if (response.status === 401 && !isDemo) return;
      if (error || !data) {
        setApiError(problemCode(error, "createError"));
        return;
      }
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ["discover-events"] }),
        queryClient.cancelQueries({ queryKey: ["my-events"] }),
      ]);
      queryClient.setQueryData(["event", data.id], data);
      updateSavedEventLists(queryClient, data);
      let photoFailures = 0;
      if (!event?.imported && settings.photosEnabled) {
        const toRemove = Array.from(removedPhotos);
        const replacements = Math.max(0, data.photoCount + uploads.photos.length - photoLimit);
        const removePhotos = async (ids: string[]) => {
          for (const id of ids) {
            try { await uploads.remove(data.id, id); }
            catch { photoFailures++; }
          }
        };
        // At capacity, free only the slots needed for staged replacements first.
        await removePhotos(toRemove.slice(0, replacements));
        photoFailures += await uploads.upload(data.id, undefined, typeof chosenCover === "number" ? chosenCover : undefined);
        if (typeof chosenCover === "string" && !removedPhotos.has(chosenCover)) {
          try { await uploads.setCover(data.id, chosenCover); }
          catch { photoFailures++; }
        }
        // Let the navigation guard observe that the batch finished before replacing the form.
        if (uploads.photos.length) await new Promise<void>((complete) => requestAnimationFrame(() => complete()));
        await removePhotos(toRemove.slice(replacements));
      }
      void queryClient.invalidateQueries({ queryKey: ["discover-events"] });
      void queryClient.invalidateQueries({ queryKey: ["my-events", "hosting"] });
      router.replace({ pathname: "/events/[id]", params: { id: data.id, ...(photoFailures ? { coverError: String(photoFailures) } : {}) } });
    } catch {
      setSubmitError("createError");
    } finally {
      setSubmitting(false);
    }
  }

  const scheduled = freshStartNow(whenDraft);
  const startInstant = localDateTimeToIso(scheduled.start.date, scheduled.start.time, timeZoneId);
  const endInstant = localDateTimeToIso(scheduled.end.date, scheduled.end.time, timeZoneId);
  const scheduleError = startInstant && endInstant && Date.parse(endInstant) <= Date.parse(startInstant) ? "end" : null;
  const validated = validateCreateEventForm({
    title,
    description,
    externalUrl,
    startDate: scheduled.start.date,
    startTime: scheduled.start.time,
    endDate: scheduled.end.date,
    endTime: scheduled.end.time,
    timeZoneId,
    address,
    location: location ?? { longitude: Number.NaN, latitude: Number.NaN },
    visibility,
    approvalMode,
    tags,
    languages,
    invitedFriendTags: visibility === "friends_only" ? invitedFriendTags : undefined,
  }, undefined, event?.imported === true);
  const blocker = validated.ok ? null : validated.error;
  const submitLabel = t(editing ? "createEvent.saveChanges" : "createEvent.submit");
  const blockerText = blocker ? t(`createEvent.errors.${blocker}`) : null;
  const stagedCover = uploads.photos.find((photo) => photo.key === chosenCover);
  const remoteCover = event?.photos?.find((photo) => chosenCover ? photo.id === chosenCover : photo.thumbUrl === event.coverPhotoUrl);
  const coverUri = stagedCover?.uri ?? (remoteCover && !removedPhotos.has(remoteCover.id) ? remoteCover.thumbUrl : undefined);
  const galleryCount = (event?.photos?.length ?? 0) - removedPhotos.size + uploads.photos.length;

  async function pickCover() {
    const [photo] = await uploads.pick(1);
    if (!photo) return;
    if (stagedCover) uploads.drop(stagedCover.key);
    setChosenCover(photo.key);
  }


  return (
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {sheet ? null : (
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
            <Text style={styles.backText}>‹ {t("eventDetail.back")}</Text>
          </Pressable>
        )}
        {editing ? <Text style={styles.heading}>{t("createEvent.editHeading")}</Text> : null}
        {isDemo ? <Text style={styles.demoNotice}>{t("createEvent.demoNotice")}</Text> : null}
        <View style={[styles.columns, wide && styles.columnsWide]}>
          <View testID="event-create-fields" style={[styles.card, wide && styles.cardSide]}>
            <Text style={styles.label}>{t("createEvent.requiredNote")}</Text>
            <Field required label={t("createEvent.titleLabel")} value={title} onChangeText={setTitle} maxLength={200}
              placeholder={t("createEvent.titleExample", { example: t(`createEvent.titleExamples.${titleExample}`) })}
              onFocus={() => setTitleFocused(true)} onBlur={() => setTitleFocused(false)} />
            {!event?.imported && settings.photosEnabled ? <View style={styles.coverField}>
              <Text style={styles.label}>{t("coverPhoto.label")}</Text>
              {coverUri ? <Image source={{ uri: coverUri }} style={styles.coverPreview} accessibilityLabel={t("coverPhoto.label")} /> : null}
              <GradientButton variant="tonal" label={t(coverUri ? "coverPhoto.replace" : "coverPhoto.upload")}
                disabled={submitting || uploads.picking || Boolean(suspension) || (galleryCount >= photoLimit && !stagedCover)}
                onPress={() => void pickCover()} />
              {galleryCount >= photoLimit && !stagedCover ? <Text style={styles.label}>{t("photos.full")}</Text> : null}
              {uploads.error === "pick" && !advancedOpen ? <Text accessibilityRole="alert" style={styles.error}>{t("coverPhoto.pickError")}</Text> : null}
            </View> : null}
            <SuspendedBanner suspension={suspension} />
            {wide ? <Text style={styles.label}>{t("createEvent.tags")} <Text style={styles.requiredMark}>*</Text></Text> : (
              <Pressable testID="event-create-tags" accessibilityRole="button"
                accessibilityLabel={t("createEvent.tags")} accessibilityState={{ expanded: tagsOpen }} aria-expanded={tagsOpen}
                onPress={() => setTagsOpen((open) => !open)} style={styles.disclosure}>
                <Text style={[styles.label, styles.disclosureCopy]}>{t("createEvent.tags")} <Text style={styles.requiredMark}>*</Text></Text>
                <Ionicons name={tagsOpen ? "chevron-up" : "chevron-down"} size={20} color={theme.ink} />
              </Pressable>
            )}
            {showTagOptions || tags.length > 0 ? <View style={styles.chips} testID="event-create-tag-options">
              {(showTagOptions ? EVENT_TAGS : tags).map((tag) => {
                const selected = tags.includes(tag);
                const label = t(`tags.${tag}`);
                return (
                  <Chip
                    key={tag}
                    label={selected && tags[0] === tag ? `${label} · ${t("createEvent.mainType")}` : label}
                    selected={selected}
                    onPress={showTagOptions ? () => setTags((current) => selected ? current.filter((item) => item !== tag) : [...current, tag]) : undefined}
                  />
                );
              })}
            </View> : null}
            {validationError === "tags" ? <Text accessibilityRole="alert" style={styles.error}>{t("createEvent.errors.tags")}</Text> : null}
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: languagesOpen }}
              onPress={() => setLanguagesOpen((open) => !open)} style={styles.disclosure}>
              <Text style={[styles.label, styles.disclosureCopy]}>{t("eventLanguage.label")}{languages.length ? ` · ${languages.map((language) => t(`profile.languages.${language}`)).join(", ")}` : ""}</Text>
              <Ionicons name={languagesOpen ? "chevron-up" : "chevron-down"} size={20} color={theme.ink} />
            </Pressable>
            {languagesOpen ? <EventLanguageChoices value={languages} onChange={setLanguages} /> : null}
            <EventTimingChoices required
              choice={whenDraft.choice}
              duration={whenDraft.duration}
              onChoice={(choice) => setWhenDraft((current) => choice === "now" ? selectStartNow(current) : selectScheduleLater(freshStartNow(current)))}
              onDuration={(minutes) => setWhenDraft((current) => selectDuration(current, minutes))}
            >
              <EventWhenFields draft={whenDraft} onStartDate={changeStartDate} onStartTime={changeStartTime}
                onEndDate={changeEndDate} onEndTime={changeEndTime} />
            </EventTimingChoices>
            {scheduleError ? <Text accessibilityRole="alert" style={styles.error}>{t("createEvent.errors.end")}</Text> : null}
          </View>
          <View testID="event-create-location" style={[styles.card, wide && styles.cardSide]}>
            <GradientHeader>
              <Text style={styles.locationTitle}>{t("createEvent.locationTitle")} <Text style={styles.requiredMark}>*</Text></Text>
              <Text style={styles.locationHelp}>{t("createEvent.locationTap")}</Text>
            </GradientHeader>
            <View style={styles.locationBody}>
              <AddressSearch
                center={location ?? mapView.center}
                value={address}
                includePostcode
                skipSearchValue={skipAddressSearch ?? undefined}
                onChangeText={(value) => {
                  locationSequence.current++;
                  setLocationNotice(null);
                  setAddress(value);
                  setSkipAddressSearch(null);
                  if (!value.trim()) setLocation(null);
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
              <View testID="event-create-map" style={styles.map}>
                <Map
                  center={mapView.center}
                  zoom={mapView.zoom}
                  focus={focus}
                  styleUrl={mapStyleUrl()}
                  markers={location ? [{ id: "draft-location", title: address || t("createEvent.location"), coordinate: location }] : []}
                  onMapPress={(next) => void chooseMapLocation(next, Boolean(location))}
                />
              </View>
            </View>
          </View>
        </View>
        <View style={styles.card}>
          <Pressable testID="event-create-advanced" accessibilityRole="button"
            accessibilityLabel={t("createEvent.advancedOptions")} accessibilityState={{ expanded: advancedOpen }} aria-expanded={advancedOpen}
            onPress={() => setAdvancedOpen((open) => !open)} style={styles.disclosure}>
            <Text style={[styles.label, styles.disclosureCopy]}>{t("createEvent.advancedOptions")}</Text>
            <Ionicons name={advancedOpen ? "chevron-up" : "chevron-down"} size={20} color={theme.ink} />
          </Pressable>
          {advancedOpen ? <>
            <Field label={t("createEvent.descriptionLabel")} value={description} onChangeText={setDescription} multiline maxLength={4000} />
            {!event?.imported ? <>
              <Field label={t("createEvent.externalUrlLabel")} value={externalUrl} onChangeText={setExternalUrl}
                url placeholder="https://" />
              {externalUrl.trim() && !parseEventExternalUrl(externalUrl) ? <Text accessibilityRole="alert" style={styles.error}>
                {t("createEvent.errors.externalUrl")}
              </Text> : null}
              <EventContentSwitches value={settings} onChange={(next) => {
                if (!next.photosEnabled) {
                  for (const photo of uploads.photos) uploads.drop(photo.key);
                  setRemovedPhotos(new Set());
                  setChosenCover(undefined);
                }
                setSettings(next);
              }} confirm={editing} disabled={submitting || uploads.picking || Boolean(suspension)} />
              {settings.photosEnabled ? <EventPhotoPicker occupied={event?.photos?.filter((photo) => photo.uploadedByUserId !== event.hostUserId).length ?? 0} remote={event?.photos?.filter((photo) => photo.uploadedByUserId === event.hostUserId) ?? []} removed={removedPhotos}
                cover={chosenCover ?? event?.photos?.find((photo) => photo.thumbUrl === event.coverPhotoUrl)?.id} onCover={setChosenCover}
                onRemove={(id) => setRemovedPhotos((ids) => new Set([...ids, id]))}
                uploads={uploads} disabled={submitting || Boolean(suspension)} /> : null}
            </> : null}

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
          </> : null}
        </View>
      </ScrollView>
      <View testID="event-create-footer" style={styles.footer}>
        {blockerText ? <Text accessibilityRole="alert" style={styles.footerReason}>{blockerText}</Text> : null}
        {submitError ? <Text accessibilityRole="alert" style={styles.error}>{t(`createEvent.${submitError}`)}</Text> : null}
        {submitError === "signInRequired" ? <SignInButton onSignedIn={() => setSubmitError(null)} /> : null}
        {apiError ? <Text accessibilityRole="alert" style={styles.error}>{t(problemMessageKey(apiError, "createEvent.createError"))}</Text> : null}
        <GradientButton
          label={submitLabel}
          onPress={() => void submit()}
          busy={submitting}
          disabled={Boolean(blocker) || submitting || uploads.picking || Boolean(suspension)}
          accessibilityLabel={blockerText ? `${submitLabel}. ${blockerText}` : submitLabel}
          accessibilityState={{ disabled: Boolean(blocker) || submitting }}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

function Field(props: { required?: boolean; label: string; value: string; onChangeText: (value: string) => void; multiline?: boolean; maxLength?: number; url?: boolean; placeholder?: string; onFocus?: () => void; onBlur?: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{props.label}{props.required ? <Text style={styles.requiredMark}> *</Text> : null}</Text>
      <TextInput
        accessibilityLabel={props.label}
        {...(Platform.OS === "web" && props.required ? { "aria-required": true } : {})}
        value={props.value}
        onChangeText={props.onChangeText}
        multiline={props.multiline}
        maxLength={props.maxLength}
        placeholder={props.placeholder}
        onFocus={props.onFocus}
        onBlur={props.onBlur}
        keyboardType={props.url ? "url" : undefined}
        autoCapitalize={props.url ? "none" : undefined}
        placeholderTextColor={theme.muted}
        selectionColor={theme.primary}
        style={[styles.input, props.multiline && styles.multiline]}
      />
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
        <FullscreenDialog transparent visible label={label} onClose={() => setOpen(false)}>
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
        </FullscreenDialog>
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
    heading: { color: theme.primaryText, ...typography.heading, fontSize: 32, lineHeight: 40 },
    demoNotice: { color: theme.warning, backgroundColor: theme.warningSubtle, borderRadius: 10, padding: 12, fontSize: 14, lineHeight: 20 },
    disclosure: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 },
    disclosureCopy: { flex: 1, gap: 3 },
    columns: { gap: 16 },
    columnsWide: { flexDirection: "row", alignItems: "flex-start" },
    selects: { gap: 12 },
    card: { alignSelf: "stretch", backgroundColor: theme.surface, borderRadius: 18, padding: 16, gap: 8, ...theme.shadow },
    cardSide: { flex: 1, minWidth: 0 },
    field: { gap: 6 },
    pickerHost: { position: "relative", minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface, paddingHorizontal: 12, justifyContent: "center" },
    selectField: { gap: 6, alignSelf: "stretch" },
    footer: { flexShrink: 0, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.line, backgroundColor: theme.surface, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, gap: 8 },
    footerReason: { color: theme.muted, fontSize: 14, lineHeight: 20 },
    label: { color: theme.ink, fontSize: 14, lineHeight: 20, fontWeight: "700" },
    helper: { color: theme.muted, fontSize: 14, lineHeight: 20 },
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
    locationHelp: { color: theme.onPrimary, fontSize: 14, lineHeight: 20, marginTop: 4 },
    locationBody: { gap: 12, marginTop: 12 },
    locationButton: { alignSelf: "flex-start", minHeight: 40, justifyContent: "center", paddingHorizontal: 13, borderRadius: 20, backgroundColor: theme.primarySubtle, borderWidth: 1, borderColor: theme.line },
    locationButtonText: { color: theme.primaryText, fontSize: 14, lineHeight: 20, fontWeight: "700" },
    locationNoticeError: { color: theme.danger, fontSize: 14, lineHeight: 20 },
    map: { height: 280, borderRadius: 14, overflow: "hidden" },
    requiredMark: { color: theme.danger },
    coverField: { gap: 8 },
    coverPreview: { width: "100%", height: 100, borderRadius: 12, backgroundColor: theme.surfaceMuted },
    error: { color: theme.danger, backgroundColor: theme.dangerSubtle, borderRadius: 8, padding: 10, fontSize: 14, lineHeight: 20 },
  });
}
