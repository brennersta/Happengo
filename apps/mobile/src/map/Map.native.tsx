import { tourEntrance } from "@/tour/tourEntrance";
import { tourPreviewColors } from "@/tour/tourPreviewColors";
import { createMapPressGate } from "./mapPressGate";
import { Camera, Map as NativeMap, Marker, type CameraRef, type MapRef } from "@maplibre/maplibre-react-native";
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from "react-native";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { HappengoMapProps, MapMarker } from "./types";
import { centeredAuraPosition, EVENT_MARKER_COLOR, INCIDENT_MARKER_COLOR, LIVE_AURA_COLOR, LIVE_AURA_SIZE, liveAuraMode, MARKER_PIN_SIZE, MARKER_STROKE_COLOR, PIN_DOT_COLOR, PIN_DOT_SIZE } from "./markerStyle";
import { anchorForMarker, clusterColors, clusterGroup, clusterMaxZoom, clusterTarget, createMarkerIndex, isClusterFeature, markerFeatures, markerSignature, spiderOffsets } from "./clusterMarkers";

const worldBounds: [number, number, number, number] = [-180, -85, 180, 85];
const nativeMarkerWidth = 40;
const nativeMarkerHeight = 48;
const nativePinLeft = 7;
const nativePinTop = nativeMarkerHeight - 18.3848 - MARKER_PIN_SIZE / 2;
const nativeAuraPosition = centeredAuraPosition(nativePinLeft, nativePinTop);

export function Map({ center, zoom = 11, styleUrl, navigationInset: _navigationInset = null, largeZoomControls: _largeZoomControls = false, controlsHidden: _controlsHidden = false, onUserMove, interactive = true, markers = [], focus = null, selectedMarkerId = null, onMapIdle, onMapPress, onMarkerPress, onMarkerPositionChange, onReady, onPinPoint }: HappengoMapProps) {
  const [pressGate] = useState(createMapPressGate);
  useEffect(() => () => pressGate.dispose(), [pressGate]);
  const { t } = useTranslation();
  const cameraRef = useRef<CameraRef>(null);
  const mapRef = useRef<MapRef>(null);
  const [region, setRegion] = useState(() => ({
    west: center.longitude - 0.2,
    south: center.latitude - 0.2,
    east: center.longitude + 0.2,
    north: center.latitude + 0.2,
    zoom,
    previousZoom: zoom,
  }));
  const [spread, setSpread] = useState<{ id: number; pins: { markerId: string; longitude: number; latitude: number }[] } | null>(null);
  const signature = markerSignature(markers);
  const onReadyRef = useRef(onReady);
  const onPinPointRef = useRef(onPinPoint);
  const readyOnce = useRef(false);
  useEffect(() => {
    onReadyRef.current = onReady;
    onPinPointRef.current = onPinPoint;
  }, [onPinPoint, onReady]);
  const markReady = () => {
    if (readyOnce.current) return;
    readyOnce.current = true;
    onReadyRef.current?.();
  };
  const [spreadEpoch, setSpreadEpoch] = useState(signature);
  if (spreadEpoch !== signature) {
    setSpreadEpoch(signature);
    setSpread(null);
  }
  const index = useMemo(() => createMarkerIndex(markers), [markers]);
  const byId = useMemo(() => new globalThis.Map(markers.map((marker) => [marker.id, marker])), [markers]);
  const features = useMemo(
    () => markerFeatures(index, markers, [region.west, region.south, region.east, region.north], region.zoom),
    [index, markers, region],
  );
  useEffect(() => {
    const feature = features.find((item) => !isClusterFeature(item));
    const highlighted = markers.find((marker) => marker.tourHighlight)?.coordinate;
    const [longitude, latitude] = highlighted ? [highlighted.longitude, highlighted.latitude] : feature?.geometry.coordinates ?? [];
    if (longitude == null || latitude == null || !mapRef.current) {
      onPinPointRef.current?.(null);
      return;
    }
    void mapRef.current.project([longitude, latitude]).then(([x, y]) => {
      onPinPointRef.current?.({ x, y });
    }).catch(() => onPinPointRef.current?.(null));
  }, [features, markers]);
  useEffect(() => {
    if (!focus) return;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then(async (reduce) => {
      if (cancelled) return;
      if ("panBy" in focus) {
        const map = mapRef.current;
        if (!map) return;
        const center = await map.project(await map.getCenter());
        const target = await map.unproject([center[0] - focus.panBy.x, center[1] - focus.panBy.y]);
        if (!cancelled) cameraRef.current?.easeTo({ center: target, duration: reduce ? 0 : focus.duration ?? 200 });
        return;
      }
      cameraRef.current?.easeTo({
        center: [focus.longitude, focus.latitude],
        zoom: focus.zoom ?? 14,
        bearing: focus.bearing,
        pitch: focus.pitch,
        duration: reduce ? 0 : focus.duration ?? 600,
      });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [focus]);
  return (
    <NativeMap
      ref={mapRef}
      mapStyle={styleUrl}
      style={styles.map}
      attribution
      attributionPosition={interactive ? { bottom: 8, right: 8 } : { top: 8, right: 8 }}
      dragPan={interactive}
      touchZoom={interactive}
      doubleTapZoom={interactive}
      doubleTapHoldZoom={interactive}
      touchRotate={interactive}
      touchPitch={interactive}
      onRegionWillChange={(event) => {
        if (event.nativeEvent.userInteraction) onUserMove?.(true);
      }}
      onDidFinishLoadingMap={() => markReady()}
      onRegionIsChanging={() => {
        const selected = markers.find((marker) => marker.id === selectedMarkerId);
        if (!selected) return;
        const coordinate = spread?.pins.find((pin) => pin.markerId === selected.id) ?? selected.coordinate;
        void mapRef.current?.project([coordinate.longitude, coordinate.latitude]).then(([x, y]) =>
          onMarkerPositionChange?.({ x, y })).catch(() => {});
      }}
      onRegionDidChange={(event) => {
        markReady();
        const nativeEvent = event.nativeEvent;
        onUserMove?.(false);
        const [west, south, east, north] = nativeEvent.bounds;
        if (Math.abs(region.zoom - nativeEvent.zoom) > 0.4) setSpread(null);
        setRegion({ west, south, east, north, zoom: nativeEvent.zoom, previousZoom: region.zoom });
        onMapIdle?.({
          southWest: { longitude: west, latitude: south },
          northEast: { longitude: east, latitude: north },
        }, nativeEvent.zoom, {
          longitude: nativeEvent.center[0],
          latitude: nativeEvent.center[1],
          bearing: nativeEvent.bearing,
          pitch: nativeEvent.pitch,
        });
        const selected = markers.find((marker) => marker.id === selectedMarkerId);
        if (selected) {
          const fanned = spread?.pins.find((pin) => pin.markerId === selected.id);
          const anchor = selected.placeCount ? selected.coordinate
            : fanned ?? anchorForMarker(index, [west, south, east, north], nativeEvent.zoom, selected.id, spread?.id ?? null);
          const coordinate = anchor ?? selected.coordinate;
          void mapRef.current?.project([coordinate.longitude, coordinate.latitude]).then(([x, y]) => {
            onMarkerPositionChange?.({ x, y });
          });
        }
      }}
      onPress={interactive && onMapPress ? ({ nativeEvent }) => {
        const [longitude, latitude] = nativeEvent.lngLat;
        pressGate.map(() => onMapPress({ longitude, latitude }));
      } : undefined}
    >
      <Camera
        ref={cameraRef}
        initialViewState={{
          center: [center.longitude, center.latitude],
          zoom,
        }}
        maxZoom={clusterMaxZoom}
        maxBounds={worldBounds}
      />
      {features.map((feature) => {
        const [longitude, latitude] = feature.geometry.coordinates;
        if (longitude == null || latitude == null) return null;
        if (isClusterFeature(feature)) {
          if (spread?.id === feature.properties.cluster_id) {
            return <Fragment key={`spread:${feature.properties.cluster_id}`}>{spread.pins.map((pin) => {
              const marker = byId.get(pin.markerId);
              if (!marker) return null;
              return (
                <PointMarker
                  key={`spread:${pin.markerId}`}
                  marker={marker}
                  longitude={pin.longitude}
                  latitude={pin.latitude}
                  onPress={() => {
                    pressGate.marker();
                    void mapRef.current?.project([pin.longitude, pin.latitude]).then(([x, y]) => {
                      onMarkerPress?.(marker.id, { x, y });
                    });
                  }}
                />
              );
            })}</Fragment>;
          }
          const group = clusterGroup(feature.properties.events, feature.properties.incidents);
          const colors = clusterColors(group);
          const count = feature.properties.point_count;
          const clusterId = feature.properties.cluster_id;
          return (
            <Marker
              key={`cluster:${clusterId}`}
              id={`cluster:${clusterId}`}
              lngLat={[longitude, latitude]}
              anchor="center"
              onPress={() => {
                pressGate.marker();
                const target = clusterTarget(index, clusterId, region.zoom);
                if (target.type === "zoom") {
                  setSpread(null);
                  cameraRef.current?.fitBounds(target.bounds, { duration: 450 });
                  return;
                }
                void (async () => {
                  const origin = await mapRef.current?.project([longitude, latitude]);
                  if (!origin) return;
                  const offsets = spiderOffsets(target.markerIds.length);
                  const pins = await Promise.all(target.markerIds.map(async (markerId, pinIndex) => {
                    const offset = offsets[pinIndex] ?? { x: 0, y: 0 };
                    const placed = await mapRef.current?.unproject([origin[0] + offset.x, origin[1] + offset.y]);
                    return placed ? { markerId, longitude: placed[0], latitude: placed[1] } : null;
                  }));
                  setSpread({ id: clusterId, pins: pins.filter((pin): pin is { markerId: string; longitude: number; latitude: number } => pin != null) });
                })();
              }}
            >
              <View accessible accessibilityLabel={t(`discover.cluster.${group}`, { count })} style={[styles.cluster, { backgroundColor: colors.fill }]}>
                <Text style={[styles.clusterText, { color: colors.text }]}>{count}</Text>
              </View>
            </Marker>
          );
        }
        const marker = byId.get(feature.properties.markerId);
        if (!marker) return null;
        return (
          <PointMarker
            key={marker.id}
            marker={marker}
            longitude={longitude}
            latitude={latitude}
            onPress={() => {
              pressGate.marker();
              void mapRef.current?.project([longitude, latitude]).then(([x, y]) => {
                onMarkerPress?.(marker.id, { x, y });
              });
            }}
          />
        );
      })}
    </NativeMap>
  );
}

function PointMarker({ marker, longitude, latitude, onPress }: { marker: MapMarker; longitude: number; latitude: number; onPress: () => void }) {
  return (
    <Marker key={marker.id} id={marker.id} lngLat={[longitude, latitude]} anchor="bottom" onPress={onPress}>
              <NativeMarker title={marker.title} mainTag={marker.mainTag} tagLabel={marker.tagLabel} happeningNow={marker.happeningNow} tourMarker={marker.tourMarker} tourPulse={marker.tourPulse} tourEntranceAt={marker.tourEntranceAt} tourHighlight={marker.tourHighlight} kind={marker.kind} verifiedLabel={marker.verifiedLabel} placeCount={marker.placeCount} placeLabel={marker.placeLabel} />
    </Marker>
  );
}

const styles = StyleSheet.create({
  map: { flex: 1 },
  markerContainer: { position: "relative", width: nativeMarkerWidth, height: nativeMarkerHeight },
  marker: { position: "absolute", top: nativePinTop, left: nativePinLeft, width: MARKER_PIN_SIZE, height: MARKER_PIN_SIZE, backgroundColor: MARKER_STROKE_COLOR, borderTopLeftRadius: 13, borderTopRightRadius: 13, borderBottomRightRadius: 13, borderBottomLeftRadius: 2, borderWidth: 2, borderColor: MARKER_STROKE_COLOR, alignItems: "center", justifyContent: "center", transform: [{ rotate: "45deg" }] },
  markerDot: { width: PIN_DOT_SIZE, height: PIN_DOT_SIZE, borderRadius: PIN_DOT_SIZE / 2, backgroundColor: PIN_DOT_COLOR },
  aura: { position: "absolute", top: nativeAuraPosition.top, left: nativeAuraPosition.left, width: LIVE_AURA_SIZE, height: LIVE_AURA_SIZE, borderRadius: LIVE_AURA_SIZE / 2, backgroundColor: LIVE_AURA_COLOR },
  staticAura: { borderWidth: 3, borderColor: LIVE_AURA_COLOR, backgroundColor: "rgba(24,168,121,.14)" },
  cluster: { minWidth: 36, height: 36, paddingHorizontal: 8, borderRadius: 18, borderWidth: 2, borderColor: MARKER_STROKE_COLOR, alignItems: "center", justifyContent: "center" },
  placeBadge: { position: "absolute", top: 3, left: 0, minWidth: 18, height: 18, paddingHorizontal: 3, borderRadius: 9,
    backgroundColor: MARKER_STROKE_COLOR, color: "#14213d", textAlign: "center", fontSize: 14, lineHeight: 18, fontWeight: "800" },
  clusterText: { fontSize: 14, fontWeight: "800" },
});

function NativeMarker({ title, mainTag, tagLabel, happeningNow, tourMarker, tourPulse, tourEntranceAt, tourHighlight, kind, verifiedLabel, placeCount, placeLabel }: { title: string; mainTag?: string | null; tagLabel?: string | null; happeningNow?: boolean; tourMarker?: boolean; tourPulse?: boolean; tourEntranceAt?: number; tourHighlight?: boolean; kind?: "event" | "incident"; verifiedLabel?: string; placeCount?: number; placeLabel?: string }) {
  const [progress] = useState(() => new Animated.Value(0));
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { if (mounted) setReduceMotion(enabled); });
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => { mounted = false; subscription.remove(); };
  }, []);
  const entrance = tourEntranceAt != null;
  const { pinDuration, rippleDuration } = tourEntrance;
  const entranceDuration = pinDuration + rippleDuration;
  const revealEnd = pinDuration / entranceDuration;
  const [entranceProgress] = useState(() => new Animated.Value(
    tourEntranceAt ? Math.min(1, Math.max(0, (Date.now() - tourEntranceAt) / entranceDuration)) : 1,
  ));
  useEffect(() => {
    if (!entrance) return;
    if (!tourEntranceAt || reduceMotion) {
      entranceProgress.setValue(1);
      return;
    }
    const elapsed = Math.min(entranceDuration, Math.max(0, Date.now() - tourEntranceAt));
    entranceProgress.setValue(elapsed / entranceDuration);
    if (elapsed === entranceDuration) return;
    const animation = Animated.timing(entranceProgress, {
      toValue: 1, duration: entranceDuration - elapsed, easing: Easing.linear, useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [entrance, entranceDuration, entranceProgress, reduceMotion, tourEntranceAt]);
  const entrancePinScale = entranceProgress.interpolate({ inputRange: [0, revealEnd, 1], outputRange: [0.78, 1, 1] });
  const entrancePinOpacity = entranceProgress.interpolate({ inputRange: [0, revealEnd, 1], outputRange: [0, 1, 1] });
  const entranceRingScale = entranceProgress.interpolate({ inputRange: [0, revealEnd, 1], outputRange: [1, 1, 1.75] });
  const entranceRingOpacity = entranceProgress.interpolate({
    inputRange: [0, revealEnd, revealEnd + 0.04, 1], outputRange: [0, 0, 0.42, 0],
  });
  const aura = liveAuraMode(happeningNow || (tourPulse && !reduceMotion), reduceMotion);
  useEffect(() => {
    if (aura !== "pulse") { progress.stopAnimation(); progress.setValue(0); return; }
    const animation = tourHighlight
      ? Animated.loop(Animated.timing(progress, { toValue: 1, duration: 1500, useNativeDriver: true }))
      : Animated.loop(Animated.sequence([
        Animated.timing(progress, { toValue: 1, duration: 850, useNativeDriver: true }),
        Animated.timing(progress, { toValue: 0, duration: 850, useNativeDriver: true }),
      ]), { iterations: tourPulse && !tourMarker ? 3 : -1 });
    progress.setValue(0);
    animation.start();
    return () => animation.stop();
  }, [aura, progress, tourPulse, tourHighlight, tourMarker]);
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.75] });
  const opacity = tourHighlight
    ? progress.interpolate({ inputRange: [0, 0.42, 0.48, 0.9, 1], outputRange: [0, 0, 0.55, 0, 0] })
    : progress.interpolate({ inputRange: [0, 1], outputRange: [0.4, 0] });
  const pinScale = progress.interpolate({ inputRange: [0, 0.55, 1], outputRange: [1, 1.14, 1] });
  return (
    <View accessible accessibilityLabel={placeLabel ? `${title}, ${placeLabel}` : `${title}${tagLabel || mainTag ? `, ${tagLabel || mainTag}` : ""}${happeningNow ? ", happening now" : ""}${verifiedLabel ? `, ${verifiedLabel}` : ""}`} style={styles.markerContainer}>
      {entrance && Boolean(tourEntranceAt) && !reduceMotion ? (
        <Animated.View style={[styles.aura, {
          backgroundColor: "transparent", borderWidth: 2, borderColor: tourPreviewColors.coral,
          opacity: entranceRingOpacity, transform: [{ scale: entranceRingScale }],
        }]} />
      ) : null}
      {!entrance && aura !== "none" ? <Animated.View style={[styles.aura, tourPulse && { backgroundColor: tourMarker ? tourPreviewColors.coral : EVENT_MARKER_COLOR }, aura === "static" ? styles.staticAura : { transform: [{ scale }], opacity }]} /> : null}
      <Animated.View style={[styles.marker, {
        backgroundColor: tourMarker ? tourPreviewColors.coral : kind === "incident" ? INCIDENT_MARKER_COLOR : EVENT_MARKER_COLOR,
        transform: [{ rotate: "45deg" }, { scale: entrance ? entrancePinScale : tourHighlight && !reduceMotion ? pinScale : 1 }],
        ...(entrance ? { opacity: entrancePinOpacity } : {}),
      }]}>
        <View style={styles.markerDot} />
      </Animated.View>
      {placeCount ? <Text style={styles.placeBadge}>{placeCount}</Text> : null}
      {verifiedLabel && <Text style={{ position: "absolute", top: 0, right: 2, width: 16, height: 16, borderRadius: 8,
        textAlign: "center", fontSize: 14, lineHeight: 16, fontWeight: "700", backgroundColor: "#fff", color: "#16455d" }}>✓</Text>}
    </View>
  );
}
