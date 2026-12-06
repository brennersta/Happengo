import { samePlacePages } from "@/map/samePlacePaging";
import { tourEntrance } from "@/tour/tourEntrance";
import { useReduceMotion } from "@/theme/useReduceMotion";
import { discoverEmptyState } from "@/incidents/discoverEmptyState";
import { useEventView } from "@/events/useEventView";
import { VerificationBadge } from "@/profiles/ProfileIdentity";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, ActivityIndicator, Animated, Image, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useScreenActive } from "@/navigation/useScreenActive";
import { useTranslation } from "react-i18next";
import { fetchClient } from "@/api/client";
import { AddressSearch } from "@/geocoding/AddressSearch";
import type { GeocodePlace } from "@/geocoding/photon";
import { EventLanguageChoices } from "@/events/EventLanguageChoices";
import { DateTimeField } from "@/events/DateTimeField";
import { discoverDateWindow, isCalendarDate, discoverQuery, emptyDiscoverFilters, type DiscoverFilters, type DiscoverSort } from "@/events/discoverFilters";
import { localTimeZone } from "@/events/createEventForm";
import { attendanceCountsMessage, attendanceView } from "@/events/attendanceCopy";
import { displayAddress } from "@/events/displayAddress";
import { isHappeningNow } from "@/events/liveState";
import { bboxForBounds, formatEventTime, type MapEvent } from "@/events/mapEvents";
import { popupPresence } from "@/navigation/popupPresence";
import { MapMarkerPreview } from "@/map/MapMarkerPreview";
import { discoverMapHandlers, discoverMapStore } from "@/map/discoverMapStore";
import { groupSamePlaceEvents } from "@/map/samePlaceEvents";
import { clusterMaxZoom, markerSignature } from "@/map/clusterMarkers";
import { MapPopup } from "@/navigation/MapPopup";
import { mapPopupPanelWidth } from "@/navigation/mapPopupLayout";
import { TALLINN } from "@/map/config";
import { EVENT_TAGS } from "@/map/markerStyle";
import type { LngLat, MapBounds, MapCamera, MapFocus, MapMarker, MapPoint } from "@/map/types";
import type { SavedMapView } from "@/map/mapView";
import { mergeDiscoverItems, type DiscoverItem, type DiscoverKind, type Incident } from "@/incidents/discoverItems";
import { initialMapView } from "@/map/mapView";
import { readSavedMapView, saveMapView } from "@/map/mapViewStorage";
import { readGrantedDeviceLocation, requestDeviceLocation } from "@/map/deviceLocation";
import { Wordmark } from "@/brand/Wordmark";
import { brandChipPaddingX, brandChipPaddingY, chromeMotion, chromeRevealDelayMs, controlEdge, discoverChromeHidden, discoverCreateLabelFits, discoverFrame, discoverSearchCollapsed, phoneFilterBadgeVisible, locateControlBottom, phoneLayoutWidth, phoneMapChrome, safeEdge } from "@/map/discoverChrome";
import { useTheme, useThemedStyles, wordmarkVariant } from "@/theme/ThemeProvider";
import { wideLayoutWidth, type Palette } from "@/theme/theme";
import { Chip, GradientButton, GradientHeader } from "@/theme/ui";
import { EventCoverImage } from "@/events/EventCoverImage";
import { useAnchorRef, useTourAnchor } from "@/tour/tourAnchors";
import { tourSession } from "@/tour/tourSession";
import { exampleEvent, tourEventSet, tourPresentation } from "@/tour/tourDemo";
import { TourEventDetails } from "@/tour/TourEventDetails";
import { TourMarkerPreview } from "@/tour/TourMarkerPreview";

const initialBounds: MapBounds = {
  southWest: { longitude: TALLINN.longitude - 0.05, latitude: TALLINN.latitude - 0.03 },
  northEast: { longitude: TALLINN.longitude + 0.05, latitude: TALLINN.latitude + 0.03 },
};

// Keep the real filters across navigation to Profile and back for tour replay.
let discoverFilters = { draft: emptyDiscoverFilters, applied: emptyDiscoverFilters, kind: "all" as DiscoverKind };

export default function DiscoverScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const discoverVisible = useScreenActive((path) => path === "/" || path === "/index");
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = width >= wideLayoutWidth;
  const phone = width < phoneLayoutWidth;
  const [mode, setMode] = useState<"map" | "list">("map");
  const [initialView, setInitialView] = useState<SavedMapView | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationDenied, setLocationDenied] = useState(false);
  const [bounds, setBounds] = useState(initialBounds);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [searchTarget, setSearchTarget] = useState<LngLat | null>(null);
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
  const [previewEventId, setPreviewEventId] = useState<string | null>(null);
  const [selectedMarkerPosition, setSelectedMarkerPosition] = useState<MapPoint | null>(null);
  const [phoneHeaderHeight, setPhoneHeaderHeight] = useState(56);
  const [mapSize, setMapSize] = useState({ width: 0, height: 0 });
  const [now, setNow] = useState(() => Date.now());
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [emptyInviteDismissed, setEmptyInviteDismissed] = useState(false);
  const [createOptionsOpen, setCreateOptionsOpen] = useState(false);
  const [draft, setDraft] = useState<DiscoverFilters>(discoverFilters.draft);
  const [applied, setApplied] = useState<DiscoverFilters>(discoverFilters.applied);
  const [discoverKind, setDiscoverKind] = useState<DiscoverKind>(discoverFilters.kind);
  useEffect(() => {
    discoverFilters = { draft, applied, kind: discoverKind };
  }, [draft, applied, discoverKind]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [gesture, setGesture] = useState<"idle" | "moving" | "settling">("idle");
  const [settleAt, setSettleAt] = useState<number | null>(null);
  const reduceMotion = useReduceMotion();
  const tourActive = useSyncExternalStore(tourSession.subscribe, tourSession.isActive, () => false);
  const tourStep = useSyncExternalStore(tourSession.subscribe, tourSession.getStep, () => null);
  const tour = tourPresentation(tourStep);
  const pinPoint = useSyncExternalStore(discoverMapStore.subscribe, () => discoverMapStore.getSnapshot().pinPoint, () => null);
  const lastView = useRef<(SavedMapView & { orientation?: Pick<MapCamera, "bearing" | "pitch"> }) | null>(null);
  const mapAnchor = useAnchorRef();
  const filtersAnchor = useAnchorRef();
  const listAnchor = useAnchorRef();
  const createAnchor = useAnchorRef();
  const listItemAnchor = useAnchorRef();
  const resultsAnchor = useAnchorRef();
  useTourAnchor("map", mapAnchor);
  useTourAnchor("filters", filtersAnchor);
  useTourAnchor("list", listAnchor);
  useTourAnchor("create", createAnchor);
  useTourAnchor("listItem", listItemAnchor);
  useTourAnchor(phone ? null : "results", resultsAnchor);
  const [chromeOpacity] = useState(() => new Animated.Value(1));
  const timeZoneId = useMemo(() => localTimeZone(), []);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let active = true;
    void Promise.all([readGrantedDeviceLocation(), readSavedMapView()]).then(([location, saved]) => {
      if (active) setInitialView(initialMapView(location, saved));
    }).catch(() => {
      void readSavedMapView().then((saved) => {
        if (active) setInitialView(initialMapView(null, saved));
      });
    });
    return () => { active = false; };
  }, []);
  const gestureRef = useRef(gesture);
  const onUserMove = useCallback((active: boolean) => {
    if (tourSession.isActive()) return;
    if (active) {
      setSearchTarget(null);
      gestureRef.current = "moving";
      setGesture("moving");
      return;
    }
    if (gestureRef.current !== "moving") return;
    gestureRef.current = "settling";
    setGesture("settling");
    setSettleAt(Date.now());
  }, []);
  const onMapIdle = useCallback((next: MapBounds, zoom: number, camera: MapCamera) => {
    if (tourSession.isActive()) return;
    setBounds(next);
    if (zoom >= clusterMaxZoom - 0.01) {
      setSearchTarget((target) => target && (
        Math.abs(target.longitude - camera.longitude) > 0.0001 ||
        Math.abs(target.latitude - camera.latitude) > 0.0001
      ) ? target : null);
    }
    const view = {
      center: {
        longitude: camera.longitude,
        latitude: camera.latitude,
      },
      zoom,
    };
    discoverMapStore.set({ currentView: view });
    lastView.current = { ...view, orientation: { bearing: camera.bearing, pitch: camera.pitch } };
    void saveMapView(view);
  }, []);
  const bbox = useMemo(() => bboxForBounds(bounds), [bounds]);
  const center = useMemo(() => ({
    longitude: (bounds.southWest.longitude + bounds.northEast.longitude) / 2,
    latitude: (bounds.southWest.latitude + bounds.northEast.latitude) / 2,
  }), [bounds]);
  const filtered = applied.languages.length > 0 || applied.tags.length > 0 || applied.happeningNow || applied.when !== "now";
  const loadEvents = useCallback(async (filters: DiscoverFilters, sort: DiscoverSort = "time") => {
    const { data, error, response } = await fetchClient.GET("/v1/events", {
      params: { query: discoverQuery(bbox, filters, timeZoneId, sort) },
    });
    if (error || !data) throw new Error(response.statusText || t("discover.loadError"));
    return data;
  }, [bbox, t, timeZoneId]);
  const viewportQuery = useQuery({
    queryKey: ["discover-events", bbox, timeZoneId, "", false, "now", "time", ""],
    queryFn: () => loadEvents(emptyDiscoverFilters),
    enabled: !tourActive,
    staleTime: 15_000,
    placeholderData: (previous, query) => query?.queryKey[2] === timeZoneId ? previous : undefined,
  });
  const filteredQuery = useQuery({
    queryKey: ["discover-events", bbox, timeZoneId, applied.tags.join(","), applied.happeningNow, applied.when, "time", applied.languages.join(",")],
    enabled: filtered && !tourActive,
    queryFn: () => loadEvents(applied),
    staleTime: 15_000,
    placeholderData: (previous, query) => {
      const current = [timeZoneId, applied.tags.join(","), applied.happeningNow, applied.when, "time", applied.languages.join(",")];
      return current.every((value, index) => query?.queryKey[index + 2] === value) ? previous : undefined;
    },
  });
  const popularQuery = useQuery({
    queryKey: ["discover-events", bbox, timeZoneId, applied.tags.join(","), applied.happeningNow, applied.when, "popular", applied.languages.join(",")],
    queryFn: () => loadEvents(applied, "popular"),
    enabled: mode === "list" && !tourActive,
    staleTime: 15_000,
  });
  const mapQuery = filtered ? filteredQuery : viewportQuery;
  const activeQuery = mode === "list" ? popularQuery : mapQuery;
  const realEvents: MapEvent[] = useMemo(() => activeQuery.data?.items ?? [], [activeQuery.data]);
  const [tourSearchText, setTourSearchText] = useState("");
  const [tourData, setTourData] = useState<ReturnType<typeof tourEventSet> | null>(null);
  if (tourActive && !tourData) {
    const example = {
      ...exampleEvent(TALLINN, now, t("tour.exampleTitle"), t("tour.examplePlace")),
      description: t("tour.exampleDescription"),
      tags: ["Nightlife", "Music"] satisfies MapEvent["tags"],
    };
    setTourData(tourEventSet(example));
  } else if (!tourActive && tourData) {
    setTourData(null);
  }
  const [welcomePin, setWelcomePin] = useState<{ coordinate: LngLat; entranceAt: number } | null>(null);
  const tourEvent = tourData?.nearest;
  const tourEvents = tourData?.events ?? [];
  const events = tourActive ? tourEvents : realEvents;
  const incidentsQuery = useQuery({
    queryKey: ["discover-incidents", bbox],
    enabled: !tourActive && discoverKind !== "events",
    queryFn: async () => {
      const { data, error, response } = await fetchClient.GET("/v1/incidents", { params: { query: { bbox } } });
      if (error || !data) throw new Error(response.statusText || t("incidents.loadError"));
      return data.items;
    },
    placeholderData: (previous) => previous,
    staleTime: 15_000,
  });
  const wasDiscoverVisible = useRef(discoverVisible);
  const { refetch: refetchEvents } = activeQuery;
  const { refetch: refetchIncidents } = incidentsQuery;
  useEffect(() => {
    if (discoverVisible && !wasDiscoverVisible.current && !tourActive) {
      void refetchEvents();
      if (discoverKind !== "events") void refetchIncidents();
    }
    wasDiscoverVisible.current = discoverVisible;
  }, [discoverKind, discoverVisible, refetchEvents, refetchIncidents, tourActive]);
  const items = mergeDiscoverItems(events, tour ? [] : incidentsQuery.data ?? [], tour ? "events" : discoverKind, !tour && mode === "list");
  const countSource = viewportQuery.data?.items ?? [];
  const markerLesson = tourStep === "pins" || tourStep === "preview";
  const showExtraPins = markerLesson || tourStep === "finish" || tourStep === "filters";
  const tourMapEvents = showExtraPins && tourEvent ? [
    tourEvent,
    ...[-1, 1].map((side) => ({
      ...tourEvent, id: `tour-example-${side}`,
      latitude: tourEvent.latitude + (markerLesson ? 0.003 : side < 0 ? -0.006 : -0.004),
      longitude: tourEvent.longitude + side * 0.009,
      tags: [side === 1 ? "Food" as const : "Sports" as const],
    })),
  ] : tourEvents;
  const filteredMapEvents = mapQuery.data?.items;
  const places = useMemo(() => groupSamePlaceEvents(
    (filteredMapEvents ?? []).map((value) => ({ kind: "event" as const, value })), new Date(now),
  ), [filteredMapEvents, now]);
  const selectedPlace = !tourActive && discoverKind !== "incidents"
    ? places.find(({ anchor }) => anchor.id === selectedMarkerId) : undefined;
  const selectedEvent = selectedPlace?.events.find((event) => event.id === previewEventId) ?? selectedPlace?.first;
  const placePages = selectedPlace && samePlacePages(selectedPlace.events, selectedPlace.first);
  const selectedItem: DiscoverItem | null = selectedEvent ? { kind: "event", value: selectedEvent }
    : selectedMarkerId ? items.find((item) => item.kind === "incident" && `incident:${item.value.id}` === selectedMarkerId) ?? null : null;
  const markerPlaces = tourActive
    ? (tourStep === "welcome" && !welcomePin ? [] : tourMapEvents).map((event) => ({ anchor: event, first: event, events: [event] }))
    : places;
  const markers: MapMarker[] = markerPlaces.map(({ first: event, anchor, events }) => ({
    id: anchor.id,
    placeCount: events.length > 1 ? events.length : undefined,
    placeLabel: events.length > 1 ? t("discover.samePlacePin", { count: events.length }) : undefined,
    title: markerLesson && event.id === tourEvent?.id ? t("tour.previewEventName") : event.title,
    coordinate: tourStep === "welcome" && welcomePin ? welcomePin.coordinate : { longitude: anchor.longitude, latitude: anchor.latitude },
    mainTag: event.tags[0] ?? null,
    tagLabel: event.tags[0] ? t(`tags.${event.tags[0]}`) : null,
    happeningNow: isHappeningNow(event.startAt, event.endAt, new Date(now)),
    tourPulse: tourStep === "finish" || tourStep === "pins",
    tourMarker: markerLesson || tourStep === "welcome",
    tourEntranceAt: tourStep === "welcome" ? welcomePin?.entranceAt : undefined,
    tourHighlight: markerLesson && event.id === tourEvent?.id,
    verifiedLabel: event.hostVerification ? t("publicProfile.verified", { label: event.hostVerification.label }) : undefined,
  }));
  const incidentMarkers: MapMarker[] = (incidentsQuery.data ?? []).filter((incident) => incident.isActive).map((incident) => ({
    id: `incident:${incident.id}`,
    title: t(`incidents.categories.${incident.category}`),
    coordinate: { longitude: incident.longitude, latitude: incident.latitude },
    kind: "incident",
    incidentCategory: incident.category,
  }));
  const visibleMarkers = tourActive || discoverKind === "events" ? markers : discoverKind === "incidents" ? incidentMarkers : [...markers, ...incidentMarkers];
  const activeCount = applied.tags.length + applied.languages.length + (applied.happeningNow ? 1 : 0) + (applied.when !== "now" ? 1 : 0);
  const showList = !tourActive && mode === "list";
  const showMap = !showList;
  const emptyState = discoverEmptyState({
    tour: tourActive, kind: discoverKind, filtered, count: items.length,
    events: activeQuery.status, incidents: incidentsQuery.status,
  });
  const wideList = wide && showList && !tour;
  const popupOpen = useSyncExternalStore(popupPresence.subscribe, popupPresence.getSnapshot, () => false);
  const hideWideToolbar = Platform.OS === "web" && !phone && Boolean(
    tour ? tour.detailsOpen : popupOpen && showMap,
  );
  const shownDrawer = !tourActive && filtersOpen;
  const previewOpen = !searchTarget && !tour && showMap && Boolean(selectedItem && selectedMarkerPosition);
  useEventView(discoverVisible && previewOpen && selectedItem?.kind === "event" && !selectedItem.value.isOwner
    ? selectedItem.value.id : undefined, "preview");
  const hideFloatingControls = Boolean(previewOpen || shownDrawer);
  const overlayOpen = discoverVisible && !tour && (hideFloatingControls || showList);
  useEffect(() => {
    discoverMapStore.set({ overlayOpen });
    return () => discoverMapStore.set({ overlayOpen: false });
  }, [overlayOpen]);
  const frame = discoverFrame(width, insets, wide, false);
  const createLabel = `+ ${t("discover.create")}`;
  const showCreateText = wide || discoverCreateLabelFits(frame.contentWidth, createLabel);
  const collapseSearch = !wide && discoverSearchCollapsed(frame.contentWidth);
  const showSearchField = wide || !collapseSearch || searchOpen || tourStep === "search";
  const holdChrome = searchFocused || hideFloatingControls || createOptionsOpen || tourActive;
  const phoneStack = phoneMapChrome(phone && showMap && Platform.OS === "web");
  const markerKey = markerSignature(visibleMarkers);
  useEffect(() => {
    if (!tourStep || !["pins", "preview", "details", "filters", "finish"].includes(tourStep)) return;
    discoverMapStore.set({ focus: { ...TALLINN, bearing: 0, pitch: 0, zoom: 13, duration: 0, key: Date.now() } });
  }, [tourStep]);

  useEffect(() => {
    if (!tourActive) return;
    const saved = lastView.current;
    const view = saved ?? initialView;
    if (!view) return;
    return () => discoverMapStore.set({ focus: { ...view.center, ...saved?.orientation, zoom: view.zoom, duration: 0, key: Date.now() } });
  }, [tourActive, initialView]);

  useEffect(() => {
    if (tourStep !== "welcome") return;
    const saved = lastView.current ?? initialView;
    if (!saved) return;
    const { center, zoom } = saved;
    const framing = { ...center, ...lastView.current?.orientation, zoom };
    const focusWelcome = (targetZoom: number, duration: number) => {
      discoverMapStore.set({ focus: { ...framing, zoom: targetZoom, duration, key: Date.now() } });
    };
    let active = true;
    let cameraMoving = false;
    let zoomTimer: ReturnType<typeof setTimeout> | undefined;
    let pinTimer: ReturnType<typeof setTimeout> | undefined;
    function enter(reduced: boolean) {
      if (!active) return;
      if (reduced) {
        focusWelcome(zoom, 0);
        setWelcomePin({ coordinate: center, entranceAt: 0 });
        return;
      }
      cameraMoving = true;
      focusWelcome(Math.max(0, zoom - tourEntrance.zoomOffset), 0);
      zoomTimer = setTimeout(() => {
        focusWelcome(zoom, tourEntrance.zoomDuration);
        pinTimer = setTimeout(() => {
          cameraMoving = false;
          setWelcomePin({ coordinate: center, entranceAt: Date.now() });
        }, tourEntrance.zoomDuration + 32);
      }, tourEntrance.settle);
    }
    if (Platform.OS === "web") {
      enter(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } else {
      void AccessibilityInfo.isReduceMotionEnabled().then(enter, () => enter(true));
    }
    return () => {
      active = false;
      clearTimeout(zoomTimer);
      clearTimeout(pinTimer);
      if (cameraMoving) focusWelcome(zoom, 0);
      setWelcomePin(null);
    };
  }, [initialView, tourStep]);

  useEffect(() => {
    if (tourStep !== "gesture" || reduceMotion) return;
    const saved = lastView.current ?? initialView;
    if (!saved) return;
    const previewCenter = { ...saved.center, longitude: saved.center.longitude - 6 / 2 ** saved.zoom };
    const pan = setTimeout(() => discoverMapStore.set({ focus: {
      ...previewCenter, zoom: saved.zoom, duration: 900, key: Date.now(),
    } }), 150);
    const zoom = setTimeout(() => discoverMapStore.set({ focus: {
      ...previewCenter, zoom: saved.zoom + 1, duration: 900, key: Date.now(),
    } }), 1550);
    return () => { clearTimeout(pan); clearTimeout(zoom); };
  }, [initialView, reduceMotion, tourStep]);

  useEffect(() => {
    if (tourStep !== "search" || reduceMotion) return;
    const name = "Tartu";
    const timers = Array.from(name, (_, index) =>
      setTimeout(() => setTourSearchText(name.slice(0, index + 1)), 450 + index * 260));
    timers.push(setTimeout(() => discoverMapStore.set({ focus: {
      latitude: 58.378, longitude: 26.729, zoom: 12, duration: 800, key: Date.now(),
    } }), 1850));
    return () => {
      timers.forEach(clearTimeout);
      setTourSearchText("");
      const saved = lastView.current ?? initialView;
      if (saved) discoverMapStore.set({ focus: { ...saved.center, zoom: saved.zoom, duration: 0, key: Date.now() } });
    };
  }, [initialView, reduceMotion, tourStep]);
  const tourSearchValue = reduceMotion ? "Tartu" : tourSearchText;
  const tourSearchProps = tourStep === "search" ? {
    value: tourSearchValue, skipSearchValue: tourSearchValue, onChangeText: () => {},
  } : {};

  const viewPublished = useRef(false);
  useEffect(() => {
    if (!initialView || viewPublished.current) return;
    viewPublished.current = true;
    discoverMapStore.set({ view: initialView });
  }, [initialView]);
  const msSinceMoveEnd = gesture === "settling" ? 0 : null;
  const chromeHidden = phone && showMap && discoverChromeHidden({
    mapInteracting: gesture === "moving",
    holdOpen: holdChrome,
    msSinceMoveEnd,
  });
  const panPreview = useCallback((y: number) => {
    setFocus({ panBy: { x: 0, y }, duration: 200, key: Date.now() });
  }, []);
  const clearSelectedMarker = useCallback(() => {
    setSearchTarget(null);
    setSelectedMarkerId(null);
    setPreviewEventId(null);
    setSelectedMarkerPosition(null);
  }, []);
  const dismissPreviewOnMap = useCallback(() => {
    if (previewOpen && !shownDrawer) clearSelectedMarker();
  }, [clearSelectedMarker, previewOpen, shownDrawer]);
  function openFilters() {
    if (wideList) setMode("map");
    clearSelectedMarker();
    setFiltersOpen(true);
  }
  const selectMarker = useCallback((id: string, point: MapPoint) => {
    if (tourSession.isActive()) return;
    setSearchTarget(null);
    setSelectedMarkerId(id);
    setPreviewEventId(null);
    setSelectedMarkerPosition(point);
  }, []);
  useEffect(() => {
    discoverMapHandlers.onMapIdle = onMapIdle;
    discoverMapHandlers.onMapPress = dismissPreviewOnMap;
    discoverMapHandlers.onMarkerPress = selectMarker;
    discoverMapHandlers.onMarkerPositionChange = setSelectedMarkerPosition;
    discoverMapHandlers.onUserMove = phone ? onUserMove : undefined;
    return () => {
      discoverMapHandlers.onMapIdle = undefined;
      discoverMapHandlers.onMapPress = undefined;
      discoverMapHandlers.onMarkerPress = undefined;
      discoverMapHandlers.onMarkerPositionChange = undefined;
      discoverMapHandlers.onUserMove = undefined;
    };
  }, [dismissPreviewOnMap, onMapIdle, onUserMove, phone, selectMarker]);
  useEffect(() => {
    discoverMapStore.set({ listOpen: mode === "list" });
    return () => discoverMapStore.set({ listOpen: false });
  }, [mode]);
  useEffect(() => {
    discoverMapStore.set({ focus });
  }, [focus]);
  useEffect(() => {
    discoverMapStore.set({
      markers: visibleMarkers,
      selectedMarkerId: tourActive ? null : selectedMarkerId,
      navigationInset: showMap ? frame.zoom : null,
      largeZoomControls: phone && showMap,
      controlsHidden: chromeHidden || hideFloatingControls,
    });
    // `markerKey` stands in for the marker list; `frame.zoom` is a fresh object each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chromeHidden, hideFloatingControls, markerKey, phone, selectedMarkerId, showMap, tourActive]);
  const countReady = activeQuery.isFetched && (discoverKind === "events" || incidentsQuery.isFetched);
  const filterBadge = phoneFilterBadgeVisible(discoverKind, applied);
  useEffect(() => {
    if (gesture !== "settling" || settleAt == null) return;
    const wait = Math.max(0, chromeRevealDelayMs - (Date.now() - settleAt));
    const timer = setTimeout(() => {
      gestureRef.current = "idle";
      setGesture("idle");
    }, wait);
    return () => clearTimeout(timer);
  }, [gesture, settleAt]);
  useEffect(() => {
    Animated.timing(chromeOpacity, {
      toValue: chromeHidden ? 0 : 1,
      duration: chromeMotion(reduceMotion).durationMs,
      useNativeDriver: false,
    }).start();
  }, [chromeHidden, chromeOpacity, reduceMotion]);

  function choosePlace(place: GeocodePlace) {
    clearSelectedMarker();
    setFocus({ longitude: place.longitude, latitude: place.latitude, key: Date.now() });
    if (!wide) setMode("map");
  }



  function chooseEvent(id: string) {
    const place = places.find(({ events }) => events.some((event) => event.id === id));
    if (!place) return;
    setMode("map");
    setSearchOpen(false);
    setSelectedMarkerPosition(null);
    setSelectedMarkerId(place.anchor.id);
    setPreviewEventId(id);
    const target = { longitude: place.anchor.longitude, latitude: place.anchor.latitude };
    setSearchTarget(target);
    setFocus({ ...target, zoom: clusterMaxZoom, key: Date.now() });
  }

  const eventSearchProps = !tourActive && discoverKind !== "incidents" ? {
    events: mapQuery.isPlaceholderData ? [] : filteredMapEvents ?? [],
    onSelectEvent: chooseEvent,
    placeholder: t("discover.searchPlacesAndEvents"),
  } : {};

  async function locateMe() {
    setLocating(true);
    setLocationDenied(false);
    try {
      const location = await requestDeviceLocation();
      if (!location) {
        setLocationDenied(true);
        return;
      }
      clearSelectedMarker();
      setFocus({ ...location, key: Date.now() });
    } catch {
      setLocationDenied(true);
    } finally {
      setLocating(false);
    }
  }

  const quickTimeFilters = [
    { label: "discover.whenNow", when: "now", happeningNow: false },
    { label: "discover.now", when: "now", happeningNow: true },
    { label: "discover.whenToday", when: "today", happeningNow: false },
    { label: "discover.whenWeek", when: "next7days", happeningNow: false },
  ] as const;
  const showQuickTime = !tourActive && discoverKind !== "incidents";
  const quickTime = showQuickTime ? (
    <View testID="discover-quick-time" accessibilityRole="radiogroup" accessibilityLabel={t("discover.when")} style={[styles.quickTime, phone && styles.quickTimePhone]}>
      {quickTimeFilters.map(({ label, when, happeningNow }) => {
        const checked = applied.when === when && applied.happeningNow === happeningNow;
        return (
          <Pressable key={label} accessibilityRole="radio" accessibilityState={{ checked }}
            style={[styles.quickTimeOption, phone && styles.quickTimeOptionPhone, checked && styles.quickTimeOn]}
            onPress={() => {
              if (checked) return;
              clearSelectedMarker();
              setApplied((current) => ({ ...current, when, happeningNow }));
              setDraft((current) => ({ ...current, when, happeningNow }));
            }}>
            <Text style={[styles.quickTimeLabel, phone && styles.quickTimeLabelPhone, checked && styles.quickTimeLabelOn]}>{t(label)}</Text>
          </Pressable>
        );
      })}
    </View>
  ) : null;

  const toolbar = (
      <View style={[styles.toolbar, hideWideToolbar && { display: "none" }, showMap && [styles.toolbarFloat, { top: frame.toolbarTop, left: frame.toolbarLeft, right: frame.toolbarRight }], !showMap && styles.toolbarInline]} pointerEvents="box-none" {...discoverChromeProps()}>
        <View style={[styles.bar, wide && styles.barWide]}>
          {wide ? <AddressSearch {...eventSearchProps} {...tourSearchProps} toolbar minimumToolbarWidth={wideList && width < 1100 ? 240 : 280} center={center} onSelect={choosePlace} tourAnchor="search" /> : null}
          {collapseSearch && !searchOpen ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t(eventSearchProps.events ? "discover.searchPlacesAndEvents" : "discover.searchLabel")} onPress={() => setSearchOpen(true)} style={styles.iconButton}>
              <Ionicons name="search-outline" size={18} color={theme.ink} />
            </Pressable>
          ) : null}
          <View style={styles.segment}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: mode === "map" }} accessibilityLabel={t("discover.mapView")} onPress={() => setMode("map")} style={[styles.segmentButton, mode === "map" && styles.segmentOn]}>
              <Ionicons name="map-outline" size={18} color={mode === "map" ? theme.onPrimary : theme.ink} />
            </Pressable>
            <Pressable ref={listAnchor} testID="tour-list" accessibilityRole="button" accessibilityState={{ selected: mode === "list" }} accessibilityLabel={t("discover.listView")} onPress={() => setMode("list")} style={[styles.segmentButton, mode === "list" && styles.segmentOn]}>
              <Ionicons name="list-outline" size={18} color={mode === "list" ? theme.onPrimary : theme.ink} />
            </Pressable>
          </View>
          <Pressable
            ref={filtersAnchor}
            testID="tour-filters"
            accessibilityRole="button"
            accessibilityLabel={activeCount ? t("discover.filtersCount", { count: activeCount }) : t("discover.filters")}
            accessibilityState={{ expanded: filtersOpen }}
            onPress={openFilters}
            style={styles.iconButton}
          >
            <Ionicons name="options-outline" size={18} color={theme.ink} />
            {activeCount ? <View style={styles.badge}><Text style={styles.badgeText}>{activeCount}</Text></View> : null}
          </Pressable>
          <View ref={createAnchor} collapsable={false} testID="tour-create" style={styles.createWrap}>
            <GradientButton label={showCreateText ? createLabel : "+"} accessibilityLabel={t("discover.create")} accessibilityState={{ expanded: createOptionsOpen }} onPress={() => setCreateOptionsOpen((open) => !open)} />
          </View>
        </View>
        {!wide && showSearchField ? <View style={styles.compactSearch}><AddressSearch {...eventSearchProps} {...tourSearchProps} fill autoFocus={collapseSearch && searchOpen} center={center} onSelect={choosePlace} tourAnchor="search" /></View> : null}
        {showSearchField ? quickTime : null}
        {createOptionsOpen ? (
          <View style={styles.createMenu}>
            <Text style={styles.createMenuTitle}>{t("createEvent.chooseKind")}</Text>
            <GradientButton label={t("createEvent.eventChoice")} onPress={() => { setCreateOptionsOpen(false); router.push({ pathname: "/events/create", params: { type: "event" } }); }} />
            <Pressable accessibilityRole="button" style={styles.incidentCreateOption} onPress={() => { setCreateOptionsOpen(false); router.push("/incidents/create" as never); }}>
              <Text style={styles.incidentCreateOptionText}>{t("createEvent.incidentChoice")}</Text>
            </Pressable>
          </View>
        ) : null}
        <View testID="discover-kind" style={[styles.kindSelector, !wide && styles.kindSelectorStretch]} accessibilityRole="tablist">
          {(["events", "incidents", "all"] as const).map((kind) => (
            <Pressable key={kind} accessibilityRole="tab" accessibilityState={{ selected: discoverKind === kind }} onPress={() => { setDiscoverKind(kind); clearSelectedMarker(); }} style={[styles.kindOption, !wide && styles.kindOptionGrow, discoverKind === kind && styles.kindOptionOn]}>
              <Text numberOfLines={1} style={[styles.kindText, width < 360 && styles.kindTextNarrow, discoverKind === kind && styles.kindTextOn]}>{t(`discover.kind.${kind}`)}</Text>
            </Pressable>
          ))}
        </View>
        <View ref={resultsAnchor} collapsable={false} testID="tour-results" style={styles.countPill}>
          {activeQuery.isFetching || incidentsQuery.isFetching ? <ActivityIndicator size="small" color={theme.primaryText} /> : null}
          <Text numberOfLines={1} style={styles.countText}>{t("discover.countPill", { count: items.length })}</Text>
        </View>
      </View>
  );

  const chromeMotionStyle = chromeMotion(reduceMotion).translate
    ? {
      opacity: chromeOpacity,
      transform: [{ translateY: chromeOpacity.interpolate({ inputRange: [0, 1], outputRange: [-20, 0] }) }],
    }
    : { opacity: chromeOpacity };
  const fabMotionStyle = chromeMotion(reduceMotion).translate
    ? {
      opacity: chromeOpacity,
      transform: [{ translateX: chromeOpacity.interpolate({ inputRange: [0, 1], outputRange: [72, 0] }) }],
    }
    : { opacity: chromeOpacity };
  const phoneTop = phone ? (
    <Animated.View
      pointerEvents={chromeHidden ? "none" : "box-none"}
      testID="discover-phone-header"
      onLayout={({ nativeEvent }) => setPhoneHeaderHeight(nativeEvent.layout.height)}
      {...discoverChromeProps()}
      style={[
        styles.phoneTop,
        showMap ? styles.phoneTopFloat : styles.phoneTopInline,
        { paddingTop: frame.top, paddingLeft: safeEdge(controlEdge, insets.left, "left"), paddingRight: safeEdge(controlEdge, insets.right, "right") },
        showMap ? chromeMotionStyle : null,
      ]}
    >
      <View pointerEvents="box-none" style={styles.phoneSearchRow}>
        <View style={styles.phoneMark}>
          <Image accessibilityLabel="Happengo" accessible alt="Happengo" resizeMode="contain" source={require("../../../assets/images/splash-icon.png")} style={styles.phoneMarkImage} />
        </View>
        <AddressSearch
          {...eventSearchProps}
          {...tourSearchProps}
          pill
          fill
          tourAnchor="search"
          center={center}
          hint={t(eventSearchProps.events ? "discover.searchPlacesAndEvents" : "discover.searchCompact")}
          countLabel={countReady || tour ? t("discover.searchCount", { count: items.length }) : undefined}
          busy={activeQuery.isFetching || incidentsQuery.isFetching}
          onFocusChange={setSearchFocused}
          onSelect={choosePlace}
        />
        <Pressable
          ref={filtersAnchor}
          testID="tour-filters"
          accessibilityRole="button"
          accessibilityLabel={activeCount ? t("discover.filtersCount", { count: activeCount }) : filterBadge ? t("discover.filtersActive") : t("discover.filters")}
          accessibilityState={{ expanded: filtersOpen }}
          onPress={openFilters}
          style={styles.phoneIcon}
        >
          <Ionicons name="options-outline" size={22} color={theme.ink} />
          {activeCount ? <View style={styles.badge}><Text style={styles.badgeText}>{activeCount}</Text></View> : filterBadge ? <View style={styles.dot} /> : null}
        </Pressable>
      </View>
      {quickTime}
    </Animated.View>
  ) : null;
  const phoneControls = phone && !hideFloatingControls ? (
    <Animated.View pointerEvents={chromeHidden ? "none" : "box-none"} style={[styles.phoneControls, fabMotionStyle]} {...discoverChromeProps()}>
      {showMap ? (
        <View style={[styles.phoneLocateRow, { right: frame.locateRight, bottom: safeEdge(phoneStack.locateBottom, insets.bottom, "bottom"), maxWidth: Math.max(160, width - 28 - insets.left - insets.right) }]}>
          {locating || locationDenied ? <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.locationMessage}>{t(locating ? "discover.locating" : "discover.locationDenied")}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={t("discover.locateMe")} accessibilityState={{ busy: locating }} disabled={locating} onPress={() => void locateMe()} style={styles.phoneIcon}>
            {locating ? <ActivityIndicator size="small" color={theme.primaryText} /> : <Ionicons name="locate-outline" size={22} color={theme.primaryText} />}
          </Pressable>
        </View>
      ) : null}
      <Pressable
        ref={createAnchor}
        testID="tour-create"
        accessibilityRole="button"
        accessibilityLabel={t("discover.create")}
        accessibilityState={{ expanded: createOptionsOpen }}
        onPress={() => setCreateOptionsOpen((open) => !open)}
        style={[styles.phoneFab, { right: frame.locateRight, bottom: safeEdge(phoneStack.createBottom, insets.bottom, "bottom") }]}
      >
        <Ionicons name="add" size={28} color={theme.onPrimary} />
      </Pressable>
      <Pressable
        ref={listAnchor}
        testID="tour-list"
        accessibilityRole="button"
        accessibilityLabel={mode === "map" ? t("discover.listView") : t("discover.mapView")}
        accessibilityState={{ selected: mode === "list" }}
        onPress={() => {
          if (mode === "map") {
            gestureRef.current = "idle";
            setGesture("idle");
            setMode("list");
            return;
          }
          setMode("map");
        }}
        style={[styles.phoneIcon, styles.phoneFloating, { right: frame.locateRight, bottom: safeEdge(phoneStack.toggleBottom, insets.bottom, "bottom") }]}
      >
        <Ionicons name={mode === "map" ? "list-outline" : "map-outline"} size={22} color={theme.ink} />
      </Pressable>
      {createOptionsOpen ? (
        <View style={[styles.createMenu, styles.phoneCreateMenu, { right: frame.locateRight, bottom: safeEdge(phoneStack.toggleBottom + phoneStack.size + 8, insets.bottom, "bottom") }]}>
          <Text style={styles.createMenuTitle}>{t("createEvent.chooseKind")}</Text>
          <GradientButton label={t("createEvent.eventChoice")} onPress={() => { setCreateOptionsOpen(false); router.push({ pathname: "/events/create", params: { type: "event" } }); }} />
          <Pressable accessibilityRole="button" style={styles.incidentCreateOption} onPress={() => { setCreateOptionsOpen(false); router.push("/incidents/create" as never); }}>
            <Text style={styles.incidentCreateOptionText}>{t("createEvent.incidentChoice")}</Text>
          </Pressable>
        </View>
      ) : null}
    </Animated.View>
  ) : null;

  if (!discoverVisible) return null;
  return (
    <View style={styles.screen}>
      {phone && !showMap ? phoneTop : null}
      {!phone && !showMap ? (
        <View pointerEvents={wideList ? "box-none" : undefined} style={[styles.inlineHeader,
          wideList
            ? [styles.wideListHeader, { top: frame.top, left: frame.left, right: safeEdge(mapPopupPanelWidth + 28, insets.right, "right") }]
            : { paddingTop: frame.top, paddingLeft: frame.left, paddingRight: frame.right }]}>
          <View style={styles.brandChip}><Wordmark variant={wordmarkVariant(theme)} /></View>
          {toolbar}
        </View>
      ) : null}
      <View style={styles.body}>
        {showMap ? (
          <View ref={mapAnchor} collapsable={false} testID="tour-map" style={styles.mapPane} onLayout={(event) => {
            const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
            setMapSize((current) => current.width === nextWidth && current.height === nextHeight ? current : { width: nextWidth, height: nextHeight });
          }}>
            {initialView ? null : <View style={styles.mapLoading}><ActivityIndicator /></View>}
            {tour?.previewOpen && pinPoint ? <TourMarkerPreview pin={pinPoint} mapSize={mapSize}
              topInset={phone ? phoneHeaderHeight + 8 : 62 + insets.top} bottomInset={locateControlBottom + insets.bottom} /> : null}
            {previewOpen && selectedItem && selectedMarkerPosition ? <MapMarkerPreview key={selectedMarkerId} item={selectedItem} placeEvents={placePages} onPan={panPreview} onSelectEvent={setPreviewEventId} now={now} onExpired={() => void activeQuery.refetch()} position={selectedMarkerPosition} mapSize={mapSize} topInset={phone ? phoneHeaderHeight + 8 : 62 + insets.top + (showQuickTime && showSearchField ? 52 : 0)} bottomInset={8 + insets.bottom} onClose={clearSelectedMarker} onOpen={() => {
              clearSelectedMarker();
              if (selectedItem.kind === "incident") router.push({ pathname: "/incidents/[id]" as never, params: { id: selectedItem.value.id } });
              else {
                const fromPlace = placePages && placePages.length > 1;
                if (fromPlace) discoverMapStore.set({ detailPlaceEventIds: placePages.map(({ id }) => id) });
                router.push({ pathname: "/events/[id]", params: { id: selectedItem.value.id, ...(fromPlace ? { fromPlace: "1" } : {}) } });
              }
            }} /> : null}
            {showMap && !hideFloatingControls && !createOptionsOpen && !searchFocused && emptyState === "invite" && !emptyInviteDismissed ? (
              <View pointerEvents="box-none" testID="map-empty-hint" style={[styles.mapEmptyHint, {
                left: safeEdge(12, insets.left, "left"),
                ...(phone ? { top: phoneHeaderHeight + 8 } : { bottom: frame.locateBottom }),
                maxWidth: Math.min(290, width - insets.left - insets.right - controlEdge - phoneStack.size - 24),
              }]} {...discoverChromeProps()}>
                <Text pointerEvents="none" style={styles.mapEmptyHintText}>{t("discover.emptyMapHint")}</Text>
                <Pressable accessibilityRole="link" style={styles.hintCreate}
                  onPress={() => router.push({ pathname: "/events/create", params: { type: "event" } })}>
                  <Text style={styles.hintCreateText}>{t("discover.emptyMapCreate")}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={t("discover.dismissEmptyInvite")}
                  onPress={() => setEmptyInviteDismissed(true)} style={styles.emptyInviteClose}>
                  <Ionicons name="close" size={18} color={theme.muted} />
                </Pressable>
              </View>
            ) : null}
            {!phone && !hideFloatingControls ? <View pointerEvents="box-none" {...discoverChromeProps()} style={[styles.locationControl, { right: frame.locateRight, bottom: frame.locateBottom, maxWidth: Math.max(160, width - 28 - insets.left - insets.right) }]}>
              {locating || locationDenied ? <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.locationMessage}>{t(locating ? "discover.locating" : "discover.locationDenied")}</Text> : null}
              <Pressable accessibilityRole="button" accessibilityLabel={t("discover.locateMe")} accessibilityState={{ busy: locating }} disabled={locating} onPress={() => void locateMe()} style={styles.locateButton}>
                {locating ? <ActivityIndicator size="small" color={theme.primaryText} /> : <Ionicons name="locate-outline" size={18} color={theme.primaryText} />}
                <Text numberOfLines={1} style={styles.locateText}>{t("discover.locateMe")}</Text>
              </Pressable>
            </View> : null}
          </View>
        ) : null}
      </View>

      {createOptionsOpen ? <Pressable accessibilityRole="button" accessibilityLabel={t("createEvent.closeChoices")} onPress={() => setCreateOptionsOpen(false)} style={styles.createDismissLayer} {...discoverChromeProps()} /> : null}
      {!phone && showMap ? <View pointerEvents="none" style={[styles.brandFloat, { top: frame.top, left: frame.left }]}><View style={styles.brandChip}><Wordmark variant={wordmarkVariant(theme)} /></View></View> : null}
      {!phone && showMap ? toolbar : null}
      {phone && showMap ? phoneTop : null}
      {showMap ? phoneControls : null}
      {showList ? (
        <View pointerEvents="auto" style={[StyleSheet.absoluteFill, styles.listOverlay]}>
          <MapPopup reserveTabSpace={Boolean(tour)} onClose={() => setMode("map")}>
            <View style={[styles.listPane, styles.listFull]} testID="tour-list-panel">
              <Text style={styles.listHeading}>{t("discover.itemsNearYou", { count: items.length })}</Text>
              {emptyState === "error" ? (
                <View style={styles.message}>
                  <Text style={styles.errorText}>{discoverKind !== "incidents" && activeQuery.isError ? t("discover.loadError") : t("incidents.loadError")}</Text>
                  <GradientButton label={t("discover.retry")} onPress={() => {
                    if (discoverKind !== "incidents" && activeQuery.isError) void activeQuery.refetch();
                    if (discoverKind !== "events" && incidentsQuery.isError) void incidentsQuery.refetch();
                  }} />
                </View>
              ) : emptyState === "loading" ? (
                <View style={styles.message}><ActivityIndicator /><Text style={styles.muted}>{t("discover.loading")}</Text></View>
              ) : emptyState === "invite" ? (
                <View style={styles.emptyInvite}>
                  <Text accessibilityRole="header" style={styles.listHeading}>{t("discover.emptyTitle")}</Text>
                  <Text style={styles.muted}>{t("discover.emptyInvite")}</Text>
                  <GradientButton label={t("discover.createEvent")} onPress={() => router.push({ pathname: "/events/create", params: { type: "event" } })} />
                </View>
              ) : emptyState === "incidentsEmpty" || emptyState === "noMatches" ? (
                <Text style={styles.muted}>{t(emptyState === "incidentsEmpty" ? "incidents.empty" : "discover.noMatches")}</Text>
              ) : (
                <ScrollView contentContainerStyle={[styles.listContent, phone && styles.listContentPhone]}>
                  {items.map((item, index) => (
                    <View key={`${item.kind}:${item.value.id}`} ref={index === 0 ? listItemAnchor : undefined} collapsable={false} testID={index === 0 ? "tour-listItem" : undefined}>
                      {item.kind === "event"
                        ? <EventCard event={item.value} now={now} onExpired={tour ? undefined : () => void activeQuery.refetch()} onPress={() => router.push({ pathname: "/events/[id]", params: { id: item.value.id } })} />
                        : <IncidentCard incident={item.value} onPress={() => router.push({ pathname: "/incidents/[id]" as never, params: { id: item.value.id } })} />}
                    </View>
                  ))}
                </ScrollView>
              )}
            </View>
          </MapPopup>
        </View>
      ) : null}

      {shownDrawer ? (
        <FilterDrawer
          presentation={phone ? "sheet" : "drawer"}
          draft={draft}
          events={countSource}
          now={now}
          timeZoneId={timeZoneId}
          kind={phone ? discoverKind : undefined}
          onKind={phone ? (kind) => { setDiscoverKind(kind); clearSelectedMarker(); } : undefined}
          onChange={setDraft}
          onClose={() => setFiltersOpen(false)}
          onApply={() => {
            setApplied(draft);
            setFiltersOpen(false);
          }}
          onClear={() => {
            setDraft(emptyDiscoverFilters);
            setApplied(emptyDiscoverFilters);
            if (phone) setDiscoverKind("all");
            setFiltersOpen(false);
          }}
        />
      ) : null}
      {tour?.detailsOpen && tourEvent ? <TourEventDetails event={tourEvent} /> : null}
    </View>
  );
}

function EventCard({ event, now, onPress, onExpired }: { event: MapEvent; now: number; onPress: () => void; onExpired?: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const live = isHappeningNow(event.startAt, event.endAt, new Date(now));
  const address = displayAddress(event.address);
  const attendance = attendanceView(event);
  return (
    <View style={styles.card}>
      <View style={styles.cardRow}>
        <View style={styles.thumb}><EventCoverImage uri={event.coverPhotoUrl} tag={event.tags[0]} onExpired={onExpired} /></View>
        <View style={styles.cardBody}>
          <View style={styles.titleRow}>
            <Text numberOfLines={1} style={styles.cardTitle}>{event.title}</Text>
            {live ? <Text style={styles.nowBadge}>{t("discover.now")}</Text> : null}
          </View>
          <VerificationBadge verification={event.hostVerification} iconOnly />
          <Text style={styles.meta}>{formatEventTime(event, t("localeCode"))}</Text>
          <Text numberOfLines={1} style={styles.meta}>{address ?? t("discover.addressUnavailable")}</Text>
          <Text style={styles.meta}>{attendanceCountsMessage(t, event)}</Text>
          {attendance.friendsGoing ? (
            <View accessibilityRole="text" accessibilityLabel={t("discover.friendsGoingBadge", { count: attendance.friendsGoing.count })} style={styles.friendsBadge}>
              <Ionicons name="people-outline" size={13} color={theme.primaryText} />
              <Text style={styles.friendsBadgeText}>{t("discover.friendsGoingBadge", { count: attendance.friendsGoing.count })}</Text>
            </View>
          ) : null}
        </View>
      </View>
      <GradientButton label={t("discover.viewEvent")} onPress={onPress} />
    </View>
  );
}

function IncidentCard({ incident, onPress }: { incident: Incident; onPress: () => void }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return <View style={[styles.card, styles.incidentCard]}>
    <View style={styles.cardRow}>
      <View style={styles.incidentThumb}><Ionicons name={incident.category === "fire" ? "flame" : incident.category === "traffic_collision" ? "car-sport" : "alert-circle"} size={27} color={theme.incident} /></View>
      <View style={styles.cardBody}>
        <Text style={styles.incidentLabel}>{t(`incidents.categories.${incident.category}`)}</Text>
        <Text numberOfLines={2} style={styles.meta}>{incident.description}</Text>
        <Text numberOfLines={1} style={styles.meta}>{incident.address}</Text>
        <Text style={styles.meta}>{t("incidents.reportedAgo", { time: relativeTime(incident.createdAt, i18n.language) })}</Text>
      </View>
    </View>
    <GradientButton label={t("incidents.viewIncident")} onPress={onPress} />
  </View>;
}

function relativeTime(value: string, locale: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60_000));
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (minutes < 60) return formatter.format(-minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return formatter.format(-hours, "hour");
  return formatter.format(-Math.floor(hours / 24), "day");
}

function discoverChromeProps() {
  return Platform.OS === "web" ? { dataSet: { discoverChrome: "true" } } : {};
}

function FilterDrawer({
  presentation,
  draft,
  events,
  now,
  timeZoneId,
  kind,
  onKind,
  onChange,
  onClose,
  onApply,
  onClear,
}: {
  presentation: "drawer" | "sheet";
  draft: DiscoverFilters;
  events: MapEvent[];
  now: number;
  timeZoneId: string;
  kind?: DiscoverKind;
  onKind?: (kind: DiscoverKind) => void;
  onChange: (next: DiscoverFilters) => void;
  onClose: () => void;
  onApply: () => void;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [tagsOpen, setTagsOpen] = useState(true);
  const [languagesOpen, setLanguagesOpen] = useState(draft.languages.length > 0);
  const sheet = presentation === "sheet";
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const currentTime = new Date(now);
  const customDate = isCalendarDate(draft.when);
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: timeZoneId, year: "numeric", month: "2-digit", day: "2-digit" }).format(currentTime);
  const whenCount = (when: DiscoverFilters["when"]) => {
    const window = discoverDateWindow(currentTime, when, timeZoneId);
    return window ? events.filter((event) =>
      Date.parse(event.startAt) < window.end && Date.parse(event.endAt) > window.start).length : events.length;
  };
  const liveCount = events.filter((event) => isHappeningNow(event.startAt, event.endAt, currentTime)).length;
  const liveLabel = t("discover.happeningNowOnly");
  return (
    <View pointerEvents="auto" style={[styles.drawerScrim, sheet && [styles.sheetScrim, { paddingBottom: safeEdge(0, insets.bottom, "bottom") }]]} {...discoverChromeProps()}>
      <Pressable accessibilityLabel={t("discover.closeFilters")} style={styles.scrim} onPress={onClose} />
      <View collapsable={false} testID="filters-panel" accessibilityViewIsModal style={[styles.drawer, sheet && [styles.sheet, { height: height - insets.top - insets.bottom - 8 }]]}>
        <GradientHeader>
          <View style={styles.drawerHeader}>
            <Text style={styles.drawerTitle}>{t("discover.filters")}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t("discover.closeFilters")} onPress={onClose} style={[styles.closeButton, sheet && styles.sheetClose]}>
              <Ionicons name="close" size={18} color={theme.onPrimary} />
            </Pressable>
          </View>
        </GradientHeader>
        <ScrollView style={[styles.drawerScroll, sheet && styles.sheetScroll]} contentContainerStyle={[styles.drawerBody, sheet && styles.sheetBody]}>
          {sheet && kind && onKind ? (
            <>
              <Text style={styles.section}>{t("discover.kindLabel")}</Text>
              <View style={[styles.kindSelector, styles.kindSelectorStretch]} accessibilityRole="tablist">
                {(["events", "incidents", "all"] as const).map((option) => (
                  <Pressable key={option} accessibilityRole="tab" accessibilityState={{ selected: kind === option }} onPress={() => onKind(option)} style={[styles.kindOption, styles.kindOptionGrow, kind === option && styles.kindOptionOn]}>
                    <Text numberOfLines={1} style={[styles.kindText, kind === option && styles.kindTextOn]}>{t(`discover.kind.${option}`)}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel={`${liveLabel}, ${liveCount}`}
            accessibilityState={{ checked: draft.happeningNow }}
            onPress={() => onChange({ ...draft, happeningNow: !draft.happeningNow })}
            style={styles.toggleRow}
          >
            <Text style={styles.toggleLabel}>{liveLabel} <Text style={styles.toggleCount}>{liveCount}</Text></Text>
            <View style={[styles.switchTrack, draft.happeningNow && styles.switchOn]}>
              <View style={[styles.switchThumb, draft.happeningNow && styles.switchThumbOn]} />
            </View>
          </Pressable>
          <Text style={styles.section}>{t("discover.when")}</Text>
          <View style={styles.chips}>
            {(["now", "today", "weekend", "next7days"] as const).map((when) => (
              <Chip
                key={when}
                label={t(`discover.when${when[0]!.toUpperCase()}${when.slice(1)}`)}
                count={whenCount(when)}
                selected={draft.when === when}
                onPress={() => onChange({ ...draft, when })}
              />
            ))}
            <Chip label={t("discover.whenCustom")} selected={customDate}
              count={customDate ? whenCount(draft.when) : undefined}
              onPress={() => { if (!customDate && isCalendarDate(today)) onChange({ ...draft, when: today, happeningNow: false }); }} />
          </View>
          {customDate ? <DateTimeField label={t("discover.whenDate")} mode="date" value={draft.when}
            onChange={(date) => { if (isCalendarDate(date)) onChange({ ...draft, when: date, happeningNow: false }); }} /> : null}
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: tagsOpen }}
            onPress={() => setTagsOpen(!tagsOpen)} style={styles.filterDisclosure}>
            <Text style={styles.section}>{t("discover.filterByTags")}{draft.tags.length ? ` · ${draft.tags.length}` : ""}</Text>
            <Ionicons name={tagsOpen ? "chevron-up" : "chevron-down"} size={18} color={theme.ink} />
          </Pressable>
          {tagsOpen ? <View style={styles.chips}>
            {EVENT_TAGS.map((tag) => {
              const selected = draft.tags.includes(tag);
              const count = events.filter((event) => event.tags.includes(tag)).length;
              return (
                <Chip
                  key={tag}
                  label={t(`tags.${tag}`)}
                  count={count}
                  selected={selected}
                  onPress={() => onChange({
                    ...draft,
                    tags: selected ? draft.tags.filter((item) => item !== tag) : [...draft.tags, tag],
                  })}
                />
              );
            })}
          </View> : null}
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: languagesOpen }}
            onPress={() => setLanguagesOpen(!languagesOpen)} style={styles.filterDisclosure}>
            <Text style={styles.section}>{t("eventLanguage.filter")}{draft.languages.length ? ` · ${draft.languages.length}` : ""}</Text>
            <Ionicons name={languagesOpen ? "chevron-up" : "chevron-down"} size={18} color={theme.ink} />
          </Pressable>
          {languagesOpen ? <EventLanguageChoices value={draft.languages} onChange={(languages) => onChange({ ...draft, languages })}
            countForLanguage={(language) => events.filter((event) => event.languages?.includes(language)).length} /> : null}
        </ScrollView>
        <View style={styles.drawerFooter}>
          <View collapsable={false} testID="tour-apply">
            <GradientButton label={t("discover.applyFilters")} onPress={onApply} />
          </View>
          <Pressable accessibilityRole="button" onPress={onClear} style={styles.clearButton}>
            <Text style={styles.clearText}>{t("discover.clear")}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
  screen: { flex: 1, backgroundColor: "transparent" },
  body: { flex: 1, flexDirection: "row" },
  mapPane: { flex: 1 },
  mapEmptyHint: { position: "absolute", flexDirection: "row", alignItems: "center", paddingLeft: 12, borderRadius: 12, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.line },
  mapEmptyHintText: { flexShrink: 1, paddingVertical: 6, color: theme.muted, fontSize: 14, lineHeight: 20 },
  hintCreate: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
  hintCreateText: { color: theme.primaryText, fontSize: 14, lineHeight: 20, fontWeight: "700" },
  emptyInviteClose: { width: 44, height: 44, justifyContent: "center", alignItems: "center" },
  emptyInvite: { alignSelf: "center", width: "100%", maxWidth: 340, backgroundColor: theme.surface, borderRadius: 16, padding: 14, gap: 8, ...theme.shadow },
  mapLoading: { flex: 1, alignItems: "center", justifyContent: "center" },
  locationControl: { position: "absolute", alignItems: "flex-end", gap: 8 },
  locateButton: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, borderRadius: 22, backgroundColor: theme.surface, ...theme.shadow },
  locateText: { color: theme.ink, fontSize: 14, fontWeight: "700", flexShrink: 1 },
  locationMessage: { maxWidth: 240, paddingVertical: 8, paddingHorizontal: 12, overflow: "hidden", borderRadius: 10, backgroundColor: theme.surface, color: theme.ink, fontSize: 14, lineHeight: 20, ...theme.shadow },
  listOverlay: { zIndex: 20 },
  listPane: { width: 420, maxWidth: "46%", backgroundColor: theme.surface, borderLeftWidth: 1, borderLeftColor: theme.line },
  listFull: { flex: 1, width: "100%", maxWidth: "100%", borderLeftWidth: 0 },
  listHeading: { color: theme.ink, fontSize: 20, fontWeight: "700", paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  listHeadingUnderBar: { paddingTop: 8 },
  listContent: { padding: 16, paddingBottom: 110, gap: 12 },
  brandFloat: { position: "absolute", zIndex: 5 },
  brandChip: { alignSelf: "flex-start", borderRadius: 16, backgroundColor: theme.surface, paddingHorizontal: brandChipPaddingX, paddingVertical: brandChipPaddingY, ...theme.shadow },
  inlineHeader: { gap: 8, zIndex: 4 },
  wideListHeader: { position: "absolute", zIndex: 21 },
  toolbar: { alignItems: "flex-end", gap: 8, zIndex: 4 },
  toolbarFloat: { position: "absolute" },
  toolbarInline: { position: "relative", alignSelf: "stretch" },
  createDismissLayer: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 3 },
  bar: { flexDirection: "row", alignItems: "center", gap: 8, maxWidth: "100%", alignSelf: "flex-end" },
  barWide: { alignSelf: "stretch", justifyContent: "flex-end" },
  compactSearch: { width: "100%", flexDirection: "row", zIndex: 2 },
  segment: { flexDirection: "row", backgroundColor: theme.surface, borderRadius: 12, overflow: "hidden", ...theme.shadow },
  segmentButton: { width: 40, height: 42, alignItems: "center", justifyContent: "center" },
  segmentOn: { backgroundColor: theme.primary },
  iconButton: { width: 42, height: 42, borderRadius: 12, backgroundColor: theme.surface, alignItems: "center", justifyContent: "center", ...theme.shadow },
  badge: { position: "absolute", top: -4, right: -4, minWidth: 22, minHeight: 22, borderRadius: 12, backgroundColor: theme.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  badgeText: { color: theme.onPrimary, fontSize: 14, lineHeight: 20, fontWeight: "700" },
  createWrap: { ...theme.shadow, borderRadius: 12 },
  createMenu: { width: 260, maxWidth: "100%", alignSelf: "flex-end", padding: 12, gap: 10, borderRadius: 16, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.line, ...theme.shadow },
  createMenuTitle: { color: theme.ink, fontSize: 14, fontWeight: "700" },
  incidentCreateOption: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: theme.incidentLine, backgroundColor: theme.incidentSubtle, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  incidentCreateOptionText: { color: theme.incidentText, fontSize: 14, fontWeight: "800" },
  countPill: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: theme.surface, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, ...theme.shadow },
  countText: { color: theme.ink, fontSize: 14, lineHeight: 20, fontWeight: "700" },
  kindSelector: { flexDirection: "row", alignSelf: "flex-end", maxWidth: "100%", borderRadius: 12, backgroundColor: theme.surface, padding: 3, ...theme.shadow },
  kindSelectorStretch: { alignSelf: "stretch" },
  kindOption: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 9 },
  kindOptionGrow: { flex: 1, alignItems: "center", paddingHorizontal: 4 },
  kindOptionOn: { backgroundColor: theme.primary },
  kindText: { color: theme.ink, fontSize: 14, lineHeight: 20, fontWeight: "700" },
  kindTextNarrow: { fontSize: 14, lineHeight: 20 },
  kindTextOn: { color: theme.onPrimary },
  card: { backgroundColor: theme.surface, borderRadius: 16, padding: 12, gap: 10, borderWidth: 1, borderColor: theme.line },
  cardRow: { flexDirection: "row", gap: 12 },
  thumb: { width: 92, height: 72, borderRadius: 12, overflow: "hidden" },
  cardBody: { flex: 1, gap: 2 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle: { flex: 1, color: theme.ink, fontSize: 16, fontWeight: "700" },
  nowBadge: { color: theme.live, backgroundColor: theme.liveBg, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, fontSize: 14, lineHeight: 20, fontWeight: "700", overflow: "hidden" },
  meta: { color: theme.muted, fontSize: 14, lineHeight: 20 },
  friendsBadge: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3, borderRadius: 10, backgroundColor: theme.primarySubtle, paddingHorizontal: 7, paddingVertical: 3 },
  friendsBadgeText: { color: theme.primaryText, fontSize: 14, lineHeight: 20, fontWeight: "700" },
  incidentCard: { borderColor: theme.incidentLine, backgroundColor: theme.incidentSubtle },
  incidentThumb: { width: 52, height: 52, borderRadius: 13, backgroundColor: theme.incidentSubtle, alignItems: "center", justifyContent: "center" },
  incidentLabel: { color: theme.incidentText, fontSize: 15, fontWeight: "800" },
  message: { padding: 24, gap: 10, alignItems: "center" },
  muted: { color: theme.muted, fontSize: 14, padding: 16 },
  errorText: { color: theme.danger, fontSize: 14 },
  drawerScrim: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, flexDirection: "row", zIndex: 8 },
  scrim: { flex: 1, backgroundColor: theme.scrim },
  drawer: { width: 360, maxWidth: "100%", maxHeight: "100%", backgroundColor: theme.surface, ...theme.shadow },
  drawerHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  drawerTitle: { color: theme.onPrimary, fontSize: 20, fontWeight: "700" },
  closeButton: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  drawerScroll: { flexShrink: 1, minHeight: 0 },
  drawerFooter: { flexShrink: 0, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.line, backgroundColor: theme.surface, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 },
  filterDisclosure: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44, borderTopWidth: 1, borderTopColor: theme.line },
  drawerBody: { padding: 16, gap: 14, paddingBottom: 16 },
  section: { color: theme.ink, fontSize: 16, fontWeight: "700" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  toggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12 },
  toggleLabel: { color: theme.ink, fontSize: 15, fontWeight: "600", flexShrink: 1 },
  toggleCount: { color: theme.muted, fontWeight: "400" },
  switchTrack: { width: 42, height: 24, borderRadius: 12, backgroundColor: theme.line, padding: 2 },
  switchOn: { backgroundColor: theme.primary },
  switchThumb: { width: 20, height: 20, borderRadius: 10, backgroundColor: theme.surface },
  switchThumbOn: { marginLeft: 18 },
  clearButton: { alignItems: "center", paddingVertical: 8 },
  clearText: { color: theme.primaryText, fontWeight: "700" },
  phoneTop: { alignItems: "center", gap: 6, zIndex: 6 },
  phoneSearchRow: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: 6, zIndex: 1 },
  quickTime: {
    alignSelf: "flex-start", flexDirection: "row", flexWrap: "wrap", alignItems: "center",
    justifyContent: "center", gap: 3, paddingHorizontal: 3, borderRadius: 22, backgroundColor: theme.surface,
    ...theme.shadow, shadowOpacity: (theme.shadow.shadowOpacity ?? 0) * 0.55, shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 }, elevation: 3,
  },
  quickTimePhone: {
    alignSelf: "center", width: "98%", maxWidth: 360, gap: 0, paddingHorizontal: 1,
    shadowOpacity: (theme.shadow.shadowOpacity ?? 0) * 0.4, shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  quickTimeOption: {
    minHeight: 40, minWidth: 48, alignItems: "center", justifyContent: "center",
    borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5,
  },
  quickTimeOptionPhone: { flexGrow: 1, minHeight: 32, minWidth: 44, paddingHorizontal: 8, paddingVertical: 4 },
  quickTimeOn: { backgroundColor: theme.primary },
  quickTimeLabel: { color: theme.ink, fontSize: 14, fontWeight: "700", textAlign: "center" },
  quickTimeLabelPhone: { fontSize: 12 },
  quickTimeLabelOn: { color: theme.onPrimary },
  phoneTopFloat: { position: "absolute", top: 0, left: 0, right: 0 },
  phoneTopInline: { position: "relative" },
  phoneMark: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.surface, alignItems: "center", justifyContent: "center", ...theme.shadow },
  phoneMarkImage: { width: 32, height: 32 },
  phoneIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.surface, alignItems: "center", justifyContent: "center", ...theme.shadow },
  phoneFloating: { position: "absolute" },
  phoneFab: { position: "absolute", width: 44, height: 44, borderRadius: 22, backgroundColor: theme.primary, alignItems: "center", justifyContent: "center", ...theme.shadow },
  phoneControls: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 5 },
  phoneLocateRow: { position: "absolute", flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8 },
  phoneCreateMenu: { position: "absolute", zIndex: 6 },
  dot: { position: "absolute", top: 8, right: 8, width: 10, height: 10, borderRadius: 5, backgroundColor: theme.primary, borderWidth: 2, borderColor: theme.surface },
  listContentPhone: { paddingBottom: 280 },
  sheetScrim: { flexDirection: "column", justifyContent: "flex-end" },
  sheet: { width: "100%", flexShrink: 1, minHeight: 0, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: "hidden" },
  sheetScroll: { flex: 1, minHeight: 0 },
  sheetBody: { paddingBottom: 8 },
  sheetClose: { width: 44, height: 44 },
  });
}
