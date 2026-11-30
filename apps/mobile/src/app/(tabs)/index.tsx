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
import { discoverQuery, emptyDiscoverFilters, type DiscoverFilters } from "@/events/discoverFilters";
import { localTimeZone } from "@/events/createEventForm";
import { attendanceView } from "@/events/attendanceCopy";
import { displayAddress } from "@/events/displayAddress";
import { isHappeningNow } from "@/events/liveState";
import { bboxForBounds, formatEventTime, type MapEvent } from "@/events/mapEvents";
import { MapMarkerPreview } from "@/map/MapMarkerPreview";
import { discoverMapHandlers, discoverMapStore } from "@/map/discoverMapStore";
import { markerSignature } from "@/map/clusterMarkers";
import { MapPopup } from "@/navigation/MapPopup";
import { TALLINN } from "@/map/config";
import { EVENT_TAGS } from "@/map/markerStyle";
import type { MapBounds, MapFocus, MapMarker, MapPoint } from "@/map/types";
import type { SavedMapView } from "@/map/mapView";
import { mergeDiscoverItems, type DiscoverKind, type Incident } from "@/incidents/discoverItems";
import { initialMapView } from "@/map/mapView";
import { readSavedMapView, saveMapView } from "@/map/mapViewStorage";
import { readGrantedDeviceLocation, requestDeviceLocation } from "@/map/deviceLocation";
import { Wordmark } from "@/brand/Wordmark";
import { LanguageSwitch } from "@/i18n/LanguageSwitch";
import { brandChipPaddingX, brandChipPaddingY, chromeMotion, chromeRevealDelayMs, controlEdge, discoverChromeHidden, discoverCreateLabelFits, discoverFrame, discoverSearchCollapsed, phoneFilterBadgeVisible, phoneLayoutWidth, phoneMapChrome, safeEdge } from "@/map/discoverChrome";
import { useTheme, useThemedStyles, wordmarkVariant } from "@/theme/ThemeProvider";
import { wideLayoutWidth, type Palette } from "@/theme/theme";
import { Chip, CoverPlaceholder, GradientButton, GradientHeader } from "@/theme/ui";
import { useAnchorRef, useTourAnchor } from "@/tour/tourAnchors";
import { tourSession } from "@/tour/tourSession";

const initialBounds: MapBounds = {
  southWest: { longitude: TALLINN.longitude - 0.05, latitude: TALLINN.latitude - 0.03 },
  northEast: { longitude: TALLINN.longitude + 0.05, latitude: TALLINN.latitude + 0.03 },
};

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
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
  const [selectedMarkerPosition, setSelectedMarkerPosition] = useState<MapPoint | null>(null);
  const [mapSize, setMapSize] = useState({ width: 0, height: 0 });
  const [now, setNow] = useState(() => Date.now());
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [createOptionsOpen, setCreateOptionsOpen] = useState(false);
  const [draft, setDraft] = useState<DiscoverFilters>(emptyDiscoverFilters);
  const [applied, setApplied] = useState<DiscoverFilters>(emptyDiscoverFilters);
  const [discoverKind, setDiscoverKind] = useState<DiscoverKind>("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [gesture, setGesture] = useState<"idle" | "moving" | "settling">("idle");
  const [settleAt, setSettleAt] = useState<number | null>(null);
  const reduceMotion = useReduceMotion();
  const tourActive = useSyncExternalStore(tourSession.subscribe, tourSession.isActive, () => false);
  const mapAnchor = useAnchorRef();
  const filtersAnchor = useAnchorRef();
  const listAnchor = useAnchorRef();
  const createAnchor = useAnchorRef();
  useTourAnchor("map", mapAnchor);
  useTourAnchor("filters", filtersAnchor);
  useTourAnchor("list", listAnchor);
  useTourAnchor("create", createAnchor);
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
  useEffect(() => {
    if (!locationDenied) return;
    const timer = setTimeout(() => setLocationDenied(false), 3500);
    return () => clearTimeout(timer);
  }, [locationDenied]);
  const gestureRef = useRef(gesture);
  const onUserMove = useCallback((active: boolean) => {
    if (active) {
      gestureRef.current = "moving";
      setGesture("moving");
      return;
    }
    if (gestureRef.current !== "moving") return;
    gestureRef.current = "settling";
    setGesture("settling");
    setSettleAt(Date.now());
  }, []);
  const onMapIdle = useCallback((next: MapBounds, zoom: number) => {
    setBounds(next);
    void saveMapView({
      center: {
        longitude: (next.southWest.longitude + next.northEast.longitude) / 2,
        latitude: (next.southWest.latitude + next.northEast.latitude) / 2,
      },
      zoom,
    });
  }, []);
  const bbox = useMemo(() => bboxForBounds(bounds), [bounds]);
  const center = useMemo(() => ({
    longitude: (bounds.southWest.longitude + bounds.northEast.longitude) / 2,
    latitude: (bounds.southWest.latitude + bounds.northEast.latitude) / 2,
  }), [bounds]);
  const filtered = applied.tags.length > 0 || applied.happeningNow || applied.when !== "now";
  const loadEvents = useCallback(async (filters: DiscoverFilters) => {
    const { data, error, response } = await fetchClient.GET("/v1/events", {
      params: { query: discoverQuery(bbox, filters, timeZoneId) },
    });
    if (error || !data) throw new Error(response.statusText || t("discover.loadError"));
    return data;
  }, [bbox, t, timeZoneId]);
  const viewportQuery = useQuery({
    queryKey: ["discover-events", bbox, timeZoneId, "", false, "now"],
    queryFn: () => loadEvents(emptyDiscoverFilters),
    staleTime: 15_000,
  });
  const filteredQuery = useQuery({
    queryKey: ["discover-events", bbox, timeZoneId, applied.tags.join(","), applied.happeningNow, applied.when],
    enabled: filtered,
    queryFn: () => loadEvents(applied),
    staleTime: 15_000,
  });
  const activeQuery = filtered ? filteredQuery : viewportQuery;
  const events: MapEvent[] = useMemo(() => activeQuery.data?.items ?? [], [activeQuery.data]);
  const incidentsQuery = useQuery({
    queryKey: ["discover-incidents", bbox],
    queryFn: async () => {
      const { data, error, response } = await fetchClient.GET("/v1/incidents", { params: { query: { bbox } } });
      if (error || !data) throw new Error(response.statusText || t("incidents.loadError"));
      return data.items;
    },
    staleTime: 15_000,
  });
  const items = useMemo(() => mergeDiscoverItems(events, incidentsQuery.data ?? [], discoverKind), [events, incidentsQuery.data, discoverKind]);
  const selectedItem = selectedMarkerId ? items.find((item) => item.kind === "event"
    ? item.value.id === selectedMarkerId
    : `incident:${item.value.id}` === selectedMarkerId) ?? null : null;
  const countSource = viewportQuery.data?.items ?? [];
  const markers: MapMarker[] = events.map((event) => ({
    id: event.id,
    title: event.title,
    coordinate: { longitude: event.longitude, latitude: event.latitude },
    mainTag: event.tags[0] ?? null,
    tagLabel: event.tags[0] ? t(`tags.${event.tags[0]}`) : null,
    happeningNow: isHappeningNow(event.startAt, event.endAt, new Date(now)),
  }));
  const incidentMarkers: MapMarker[] = (incidentsQuery.data ?? []).filter((incident) => incident.isActive).map((incident) => ({
    id: `incident:${incident.id}`,
    title: t(`incidents.categories.${incident.category}`),
    coordinate: { longitude: incident.longitude, latitude: incident.latitude },
    kind: "incident",
    incidentCategory: incident.category,
  }));
  const visibleMarkers = discoverKind === "events" ? markers : discoverKind === "incidents" ? incidentMarkers : [...markers, ...incidentMarkers];
  const activeCount = applied.tags.length + (applied.happeningNow ? 1 : 0) + (applied.when !== "now" ? 1 : 0);
  const showMap = mode === "map";
  const showList = mode === "list";
  const frame = discoverFrame(width, insets, wide, false);
  const createLabel = `+ ${t("discover.create")}`;
  const showCreateText = wide || discoverCreateLabelFits(frame.contentWidth, createLabel);
  const collapseSearch = !wide && discoverSearchCollapsed(frame.contentWidth);
  const showSearchField = wide || !collapseSearch || searchOpen;
  const holdChrome = searchFocused || filtersOpen || createOptionsOpen || tourActive;
  const phoneStack = phoneMapChrome(phone && showMap && Platform.OS === "web");
  const markerKey = markerSignature(visibleMarkers);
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
  const selectMarker = useCallback((id: string, point: MapPoint) => {
    setSelectedMarkerId(id);
    setSelectedMarkerPosition(point);
  }, []);
  useEffect(() => {
    discoverMapHandlers.onMapIdle = onMapIdle;
    discoverMapHandlers.onMarkerPress = selectMarker;
    discoverMapHandlers.onMarkerPositionChange = setSelectedMarkerPosition;
    discoverMapHandlers.onUserMove = phone ? onUserMove : undefined;
    return () => {
      discoverMapHandlers.onMapIdle = undefined;
      discoverMapHandlers.onMarkerPress = undefined;
      discoverMapHandlers.onMarkerPositionChange = undefined;
      discoverMapHandlers.onUserMove = undefined;
    };
  }, [onMapIdle, onUserMove, phone, selectMarker]);
  useEffect(() => {
    discoverMapStore.set({ listOpen: mode === "list" });
    return () => discoverMapStore.set({ listOpen: false });
  }, [mode]);
  useEffect(() => {
    discoverMapStore.set({
      markers: visibleMarkers,
      focus,
      selectedMarkerId,
      navigationInset: showMap ? frame.zoom : null,
      largeZoomControls: phone && showMap,
      controlsHidden: chromeHidden,
    });
    // `markerKey` stands in for the marker list; `frame.zoom` is a fresh object each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chromeHidden, focus, markerKey, phone, selectedMarkerId, showMap]);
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
    setFocus({ longitude: place.longitude, latitude: place.latitude, key: Date.now() });
    if (!wide) setMode("map");
  }

  function clearSelectedMarker() {
    setSelectedMarkerId(null);
    setSelectedMarkerPosition(null);
  }

  async function locateMe() {
    setLocating(true);
    setLocationDenied(false);
    try {
      const location = await requestDeviceLocation();
      if (!location) {
        setLocationDenied(true);
        return;
      }
      setFocus({ ...location, key: Date.now() });
    } catch {
      setLocationDenied(true);
    } finally {
      setLocating(false);
    }
  }

  const toolbar = (
      <View style={[styles.toolbar, showMap && [styles.toolbarFloat, { top: frame.toolbarTop, left: frame.toolbarLeft, right: frame.toolbarRight }], !showMap && styles.toolbarInline]} pointerEvents="box-none" {...discoverChromeProps()}>
        <View style={[styles.bar, wide && styles.barWide]}>
          {wide ? <AddressSearch center={center} onSelect={choosePlace} tourAnchor="search" /> : null}
          {collapseSearch && !searchOpen ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t("discover.searchLabel")} onPress={() => setSearchOpen(true)} style={styles.iconButton}>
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
            onPress={() => setFiltersOpen(true)}
            style={styles.iconButton}
          >
            <Ionicons name="options-outline" size={18} color={theme.ink} />
            {activeCount ? <View style={styles.badge}><Text style={styles.badgeText}>{activeCount}</Text></View> : null}
          </Pressable>
          <LanguageSwitch variant="compact" />
          <View ref={createAnchor} collapsable={false} testID="tour-create" style={styles.createWrap}>
            <GradientButton label={showCreateText ? createLabel : "+"} accessibilityLabel={t("discover.create")} accessibilityState={{ expanded: createOptionsOpen }} onPress={() => setCreateOptionsOpen((open) => !open)} />
          </View>
        </View>
        {!wide && showSearchField ? <View style={styles.compactSearch}><AddressSearch fill autoFocus={collapseSearch && searchOpen} center={center} onSelect={choosePlace} tourAnchor="search" /></View> : null}
        {createOptionsOpen ? (
          <View style={styles.createMenu}>
            <Text style={styles.createMenuTitle}>{t("createEvent.chooseKind")}</Text>
            <GradientButton label={t("createEvent.eventChoice")} onPress={() => { setCreateOptionsOpen(false); router.push({ pathname: "/events/create", params: { type: "event" } }); }} />
            <Pressable accessibilityRole="button" style={styles.incidentCreateOption} onPress={() => { setCreateOptionsOpen(false); router.push("/incidents/create" as never); }}>
              <Text style={styles.incidentCreateOptionText}>{t("createEvent.incidentChoice")}</Text>
            </Pressable>
          </View>
        ) : null}
        <View style={[styles.kindSelector, !wide && styles.kindSelectorStretch]} accessibilityRole="tablist">
          {(["events", "incidents", "all"] as const).map((kind) => (
            <Pressable key={kind} accessibilityRole="tab" accessibilityState={{ selected: discoverKind === kind }} onPress={() => { setDiscoverKind(kind); clearSelectedMarker(); }} style={[styles.kindOption, !wide && styles.kindOptionGrow, discoverKind === kind && styles.kindOptionOn]}>
              <Text numberOfLines={1} style={[styles.kindText, width < 360 && styles.kindTextNarrow, discoverKind === kind && styles.kindTextOn]}>{t(`discover.kind.${kind}`)}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.countPill}>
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
      {...discoverChromeProps()}
      style={[
        styles.phoneTop,
        showMap ? styles.phoneTopFloat : styles.phoneTopInline,
        { paddingTop: frame.top, paddingLeft: safeEdge(controlEdge, insets.left, "left"), paddingRight: safeEdge(controlEdge, insets.right, "right") },
        showMap ? chromeMotionStyle : null,
      ]}
    >
      <View style={styles.phoneMark}>
        <Image accessibilityLabel="Happengo" accessible alt="Happengo" resizeMode="contain" source={require("../../../assets/images/splash-icon.png")} style={styles.phoneMarkImage} />
      </View>
      <AddressSearch
        pill
        fill
        tourAnchor="search"
        center={center}
        hint={t("discover.searchCompact")}
        countLabel={countReady ? t("discover.searchCount", { count: items.length }) : undefined}
        busy={activeQuery.isFetching || incidentsQuery.isFetching}
        onFocusChange={setSearchFocused}
        onSelect={choosePlace}
      />
      <Pressable
        ref={filtersAnchor}
        testID="tour-filters"
        accessibilityRole="button"
        accessibilityLabel={filterBadge ? t("discover.filtersActive") : t("discover.filters")}
        accessibilityState={{ expanded: filtersOpen }}
        onPress={() => setFiltersOpen(true)}
        style={styles.phoneIcon}
      >
        <Ionicons name="options-outline" size={22} color={theme.ink} />
        {filterBadge ? <View style={styles.dot} /> : null}
      </Pressable>
    </Animated.View>
  ) : null;
  const phoneControls = phone ? (
    <Animated.View pointerEvents={chromeHidden ? "none" : "box-none"} style={[styles.phoneControls, fabMotionStyle]} {...discoverChromeProps()}>
      {showMap ? (
        <View style={[styles.phoneLocateRow, { right: frame.locateRight, bottom: safeEdge(phoneStack.locateBottom, insets.bottom, "bottom"), maxWidth: Math.max(160, width - 28 - insets.left - insets.right) }]}>
          {locationDenied ? <Text accessibilityLiveRegion="polite" style={styles.locationMessage}>{t("discover.locationDenied")}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={t("discover.locateMe")} disabled={locating} onPress={() => void locateMe()} style={styles.phoneIcon}>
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
        <View style={[styles.inlineHeader, { paddingTop: frame.top, paddingLeft: frame.left, paddingRight: frame.right }]}>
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
            {selectedItem && selectedMarkerPosition ? <MapMarkerPreview item={selectedItem} now={now} position={selectedMarkerPosition} mapSize={mapSize} onClose={clearSelectedMarker} onOpen={() => {
              if (selectedItem.kind === "incident") router.push({ pathname: "/incidents/[id]" as never, params: { id: selectedItem.value.id } });
              else router.push({ pathname: "/events/[id]", params: { id: selectedItem.value.id } });
            }} /> : null}
            {!phone ? <View style={[styles.locationControl, { right: frame.locateRight, bottom: frame.locateBottom, maxWidth: Math.max(160, width - 28 - insets.left - insets.right) }]}>
              {locationDenied ? <Text accessibilityLiveRegion="polite" style={styles.locationMessage}>{t("discover.locationDenied")}</Text> : null}
              <Pressable accessibilityRole="button" accessibilityLabel={t("discover.locateMe")} disabled={locating} onPress={() => void locateMe()} style={styles.locateButton}>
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
          <MapPopup onClose={() => setMode("map")}>
            <View style={[styles.listPane, styles.listFull]}>
              <Text style={styles.listHeading}>{t("discover.itemsNearYou", { count: items.length })}</Text>
              {activeQuery.isError || (discoverKind !== "events" && incidentsQuery.isError) ? (
                <View style={styles.message}>
                  <Text style={styles.errorText}>{activeQuery.isError ? t("discover.loadError") : t("incidents.loadError")}</Text>
                  <GradientButton label={t("discover.retry")} onPress={() => {
                    if (activeQuery.isError) void activeQuery.refetch();
                    if (discoverKind !== "events" && incidentsQuery.isError) void incidentsQuery.refetch();
                  }} />
                </View>
              ) : activeQuery.isLoading || incidentsQuery.isLoading ? (
                <View style={styles.message}><ActivityIndicator /><Text style={styles.muted}>{t("discover.loading")}</Text></View>
              ) : items.length === 0 ? (
                <Text style={styles.muted}>{t(discoverKind === "incidents" ? "incidents.empty" : filtered ? "discover.noMatches" : "discover.empty")}</Text>
              ) : (
                <ScrollView contentContainerStyle={[styles.listContent, phone && styles.listContentPhone]}>
                  {items.map((item) => item.kind === "event" ? (
                    <EventCard key={`event:${item.value.id}`} event={item.value} now={now} onPress={() => router.push({ pathname: "/events/[id]", params: { id: item.value.id } })} />
                  ) : (
                    <IncidentCard key={`incident:${item.value.id}`} incident={item.value} onPress={() => router.push({ pathname: "/incidents/[id]" as never, params: { id: item.value.id } })} />
                  ))}
                </ScrollView>
              )}
            </View>
          </MapPopup>
        </View>
      ) : null}

      {filtersOpen ? (
        <FilterDrawer
          presentation={phone ? "sheet" : "drawer"}
          draft={draft}
          counts={countSource}
          kind={phone ? discoverKind : undefined}
          onKind={phone ? (kind) => { setDiscoverKind(kind); clearSelectedMarker(); } : undefined}
          onChange={setDraft}
          onClose={() => setFiltersOpen(false)}
          onApply={() => { setApplied(draft); setFiltersOpen(false); }}
          onClear={() => {
            setDraft(emptyDiscoverFilters);
            setApplied(emptyDiscoverFilters);
            if (phone) setDiscoverKind("all");
            setFiltersOpen(false);
          }}
        />
      ) : null}
    </View>
  );
}

function EventCard({ event, now, onPress }: { event: MapEvent; now: number; onPress: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const live = isHappeningNow(event.startAt, event.endAt, new Date(now));
  const address = displayAddress(event.address);
  const attendance = attendanceView(event);
  return (
    <View style={styles.card}>
      <View style={styles.cardRow}>
        <View style={styles.thumb}><CoverPlaceholder tag={event.tags[0]} /></View>
        <View style={styles.cardBody}>
          <View style={styles.titleRow}>
            <Text numberOfLines={1} style={styles.cardTitle}>{event.title}</Text>
            {live ? <Text style={styles.nowBadge}>{t("discover.now")}</Text> : null}
          </View>
          <Text style={styles.meta}>{formatEventTime(event, t("localeCode"))}</Text>
          <Text numberOfLines={1} style={styles.meta}>{address ?? t("discover.addressUnavailable")}</Text>
          <Text style={styles.meta}>{t("eventDetail.attendingCount", { count: attendance.attendingCount })}</Text>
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
  counts,
  kind,
  onKind,
  onChange,
  onClose,
  onApply,
  onClear,
}: {
  presentation: "drawer" | "sheet";
  draft: DiscoverFilters;
  counts: MapEvent[];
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
  const sheet = presentation === "sheet";
  return (
    <View pointerEvents="auto" style={[styles.drawerScrim, sheet && styles.sheetScrim]} {...discoverChromeProps()}>
      <Pressable accessibilityLabel={t("discover.closeFilters")} style={styles.scrim} onPress={onClose} />
      <View accessibilityViewIsModal style={[styles.drawer, sheet && styles.sheet]}>
        <GradientHeader>
          <View style={styles.drawerHeader}>
            <Text style={styles.drawerTitle}>{t("discover.filters")}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t("discover.closeFilters")} onPress={onClose} style={[styles.closeButton, sheet && styles.sheetClose]}>
              <Ionicons name="close" size={18} color={theme.onPrimary} />
            </Pressable>
          </View>
        </GradientHeader>
        <ScrollView style={styles.drawerScroll} contentContainerStyle={[styles.drawerBody, sheet && styles.sheetBody]}>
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
          {sheet ? <LanguageSwitch /> : null}
          <Text style={styles.section}>{t("discover.when")}</Text>
          <View style={styles.chips}>
            {(["now", "today", "weekend", "next7days"] as const).map((when) => (
              <Chip
                key={when}
                label={t(`discover.when${when[0]!.toUpperCase()}${when.slice(1)}`)}
                selected={draft.when === when}
                onPress={() => onChange({ ...draft, when })}
              />
            ))}
          </View>
          <Text style={styles.section}>{t("discover.filterByTags")}</Text>
          <View style={styles.chips}>
            {EVENT_TAGS.map((tag) => {
              const selected = draft.tags.includes(tag);
              const count = counts.filter((event) => event.tags.includes(tag)).length;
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
          </View>
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: draft.happeningNow }}
            onPress={() => onChange({ ...draft, happeningNow: !draft.happeningNow })}
            style={styles.toggleRow}
          >
            <Text style={styles.toggleLabel}>{t("discover.happeningNowOnly")}</Text>
            <View style={[styles.switchTrack, draft.happeningNow && styles.switchOn]}>
              <View style={[styles.switchThumb, draft.happeningNow && styles.switchThumbOn]} />
            </View>
          </Pressable>
        </ScrollView>
        <View style={styles.drawerFooter}>
          <GradientButton label={t("discover.applyFilters")} onPress={onApply} />
          <Pressable accessibilityRole="button" onPress={onClear} style={styles.clearButton}>
            <Text style={styles.clearText}>{t("discover.clear")}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function useReduceMotion() {
  const [reduce, setReduce] = useState(() => {
    if (Platform.OS === "web" && typeof window !== "undefined" && typeof window.matchMedia === "function") {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return false;
  });
  useEffect(() => {
    if (Platform.OS === "web" && typeof window !== "undefined" && typeof window.matchMedia === "function") {
      const media = window.matchMedia("(prefers-reduced-motion: reduce)");
      const onChange = () => setReduce(media.matches);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    }
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { if (mounted) setReduce(enabled); });
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => { mounted = false; subscription.remove(); };
  }, []);
  return reduce;
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
  screen: { flex: 1, backgroundColor: "transparent" },
  body: { flex: 1, flexDirection: "row" },
  mapPane: { flex: 1 },
  mapLoading: { flex: 1, alignItems: "center", justifyContent: "center" },
  locationControl: { position: "absolute", right: 16, bottom: 84, alignItems: "flex-end", gap: 8 },
  locateButton: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, borderRadius: 22, backgroundColor: theme.surface, ...theme.shadow },
  locateText: { color: theme.ink, fontSize: 14, fontWeight: "700", flexShrink: 1 },
  locationMessage: { maxWidth: 240, paddingVertical: 8, paddingHorizontal: 12, overflow: "hidden", borderRadius: 10, backgroundColor: theme.surface, color: theme.ink, fontSize: 13, ...theme.shadow },
  listOverlay: { zIndex: 20 },
  listPane: { width: 420, maxWidth: "46%", backgroundColor: theme.surface, borderLeftWidth: 1, borderLeftColor: theme.line },
  listFull: { flex: 1, width: "100%", maxWidth: "100%", borderLeftWidth: 0 },
  listHeading: { color: theme.ink, fontSize: 20, fontWeight: "700", paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  listHeadingUnderBar: { paddingTop: 8 },
  listContent: { padding: 16, paddingBottom: 110, gap: 12 },
  brandFloat: { position: "absolute", zIndex: 5 },
  brandChip: { alignSelf: "flex-start", borderRadius: 16, backgroundColor: theme.surface, paddingHorizontal: brandChipPaddingX, paddingVertical: brandChipPaddingY, ...theme.shadow },
  inlineHeader: { gap: 8, zIndex: 4 },
  toolbar: { alignItems: "flex-end", gap: 8, zIndex: 4 },
  toolbarFloat: { position: "absolute" },
  toolbarInline: { position: "relative", alignSelf: "stretch" },
  createDismissLayer: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 3 },
  bar: { flexDirection: "row", alignItems: "center", gap: 8, maxWidth: "100%", alignSelf: "flex-end" },
  barWide: { maxWidth: 760 },
  compactSearch: { width: "100%", flexDirection: "row", zIndex: 2 },
  segment: { flexDirection: "row", backgroundColor: theme.surface, borderRadius: 12, overflow: "hidden", ...theme.shadow },
  segmentButton: { width: 40, height: 42, alignItems: "center", justifyContent: "center" },
  segmentOn: { backgroundColor: theme.primary },
  iconButton: { width: 42, height: 42, borderRadius: 12, backgroundColor: theme.surface, alignItems: "center", justifyContent: "center", ...theme.shadow },
  badge: { position: "absolute", top: -4, right: -4, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: theme.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  badgeText: { color: theme.onPrimary, fontSize: 10, fontWeight: "700" },
  createWrap: { ...theme.shadow, borderRadius: 12 },
  createMenu: { width: 260, maxWidth: "100%", alignSelf: "flex-end", padding: 12, gap: 10, borderRadius: 16, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.line, ...theme.shadow },
  createMenuTitle: { color: theme.ink, fontSize: 14, fontWeight: "700" },
  incidentCreateOption: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: theme.incidentLine, backgroundColor: theme.incidentSubtle, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  incidentCreateOptionText: { color: theme.incidentText, fontSize: 14, fontWeight: "800" },
  countPill: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: theme.surface, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, ...theme.shadow },
  countText: { color: theme.ink, fontSize: 13, fontWeight: "700" },
  kindSelector: { flexDirection: "row", alignSelf: "flex-end", maxWidth: "100%", borderRadius: 12, backgroundColor: theme.surface, padding: 3, ...theme.shadow },
  kindSelectorStretch: { alignSelf: "stretch" },
  kindOption: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 9 },
  kindOptionGrow: { flex: 1, alignItems: "center", paddingHorizontal: 4 },
  kindOptionOn: { backgroundColor: theme.primary },
  kindText: { color: theme.ink, fontSize: 12, fontWeight: "700" },
  kindTextNarrow: { fontSize: 11 },
  kindTextOn: { color: theme.onPrimary },
  card: { backgroundColor: theme.surface, borderRadius: 16, padding: 12, gap: 10, borderWidth: 1, borderColor: theme.line },
  cardRow: { flexDirection: "row", gap: 12 },
  thumb: { width: 92, height: 72, borderRadius: 12, overflow: "hidden" },
  cardBody: { flex: 1, gap: 2 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle: { flex: 1, color: theme.ink, fontSize: 16, fontWeight: "700" },
  nowBadge: { color: theme.live, backgroundColor: theme.liveBg, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, fontSize: 11, fontWeight: "700", overflow: "hidden" },
  meta: { color: theme.muted, fontSize: 12 },
  friendsBadge: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3, borderRadius: 10, backgroundColor: theme.primarySubtle, paddingHorizontal: 7, paddingVertical: 3 },
  friendsBadgeText: { color: theme.primaryText, fontSize: 11, fontWeight: "700" },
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
  drawerBody: { padding: 16, gap: 14, paddingBottom: 16 },
  section: { color: theme.ink, fontSize: 16, fontWeight: "700" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  toggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12 },
  toggleLabel: { color: theme.ink, fontSize: 15, fontWeight: "600" },
  switchTrack: { width: 42, height: 24, borderRadius: 12, backgroundColor: theme.line, padding: 2 },
  switchOn: { backgroundColor: theme.primary },
  switchThumb: { width: 20, height: 20, borderRadius: 10, backgroundColor: theme.surface },
  switchThumbOn: { marginLeft: 18 },
  clearButton: { alignItems: "center", paddingVertical: 8 },
  clearText: { color: theme.primaryText, fontWeight: "700" },
  phoneTop: { flexDirection: "row", alignItems: "center", gap: 6, zIndex: 6 },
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
  sheetScrim: { flexDirection: "column", justifyContent: "flex-end", paddingBottom: 90 },
  sheet: { width: "100%", maxHeight: "78%", flexShrink: 1, minHeight: 0, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: "hidden" },
  sheetBody: { paddingBottom: 8 },
  sheetClose: { width: 44, height: 44 },
  });
}
