import { useEffect, useRef, useState, type ComponentRef } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { Map as MapLibreMap, Marker as MapLibreMarker } from "maplibre-gl";
import { MAPLIBRE_WORKER_URL } from "./config";
import type { HappengoMapProps, MapMarker } from "./types";
import { createClusterMarker, createWebMarker } from "./markerFactory.web";
import { clusterColors, clusterGroup, clusterMaxZoom, clusterTarget, createMarkerIndex, isClusterFeature, spiderOffsets } from "./clusterMarkers";

import "maplibre-gl/dist/maplibre-gl.css";
import "./attribution.css";

type DrawnMarker = { marker: MapLibreMarker; onPress?: () => void };

export function Map({ center, zoom = 11, styleUrl, navigationInset = null, largeZoomControls = false, controlsHidden = false, onUserMove, interactive = true, markers = [], focus = null, selectedMarkerId = null, onMapIdle, onMapPress, onMarkerPress, onMarkerPositionChange, onReady, onPinPoint }: HappengoMapProps) {
  const { t, i18n } = useTranslation();
  const hostRef = useRef<ComponentRef<typeof View>>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef(new globalThis.Map<string, DrawnMarker>());
  const [mapReady, setMapReady] = useState(false);
  const onMapIdleRef = useRef(onMapIdle);
  const onMapPressRef = useRef(onMapPress);
  const onMarkerPositionChangeRef = useRef(onMarkerPositionChange);
  const selectedMarkerIdRef = useRef(selectedMarkerId);
  const markersDataRef = useRef(markers);
  const spreadRef = useRef<number | null>(null);
  const displayRef = useRef(new globalThis.Map<string, { longitude: number; latitude: number }>());
  const onMarkerPressRef = useRef(onMarkerPress);
  const navigationInsetRef = useRef(navigationInset);
  const onUserMoveRef = useRef(onUserMove);
  const onReadyRef = useRef(onReady);
  const onPinPointRef = useRef(onPinPoint);
  const largeZoomRef = useRef(largeZoomControls);
  const controlsHiddenRef = useRef(controlsHidden);
  const signature = JSON.stringify(markers);

  useEffect(() => {
    onMapIdleRef.current = onMapIdle;
  }, [onMapIdle]);

  useEffect(() => {
    onMapPressRef.current = onMapPress;
  }, [onMapPress]);

  useEffect(() => {
    onUserMoveRef.current = onUserMove;
  }, [onUserMove]);

  useEffect(() => {
    onReadyRef.current = onReady;
    onPinPointRef.current = onPinPoint;
  }, [onReady, onPinPoint]);

  useEffect(() => {
    onMarkerPositionChangeRef.current = onMarkerPositionChange;
    selectedMarkerIdRef.current = selectedMarkerId;
    markersDataRef.current = markers;
  }, [markers, onMarkerPositionChange, selectedMarkerId]);

  useEffect(() => {
    const container = hostRef.current as unknown as HTMLElement | null;
    if (!container) return;

    let map: MapLibreMap | null = null;
    let cancelled = false;
    setMapReady(false);

    void import("maplibre-gl").then((maplibre) => {
      if (cancelled) return;
      maplibre.setWorkerUrl(MAPLIBRE_WORKER_URL);
      map = new maplibre.Map({
        container,
        style: styleUrl,
        center: [center.longitude, center.latitude],
        zoom,
        renderWorldCopies: false,
        maxZoom: clusterMaxZoom,
        maxBounds: [
          [-179.9, -85],
          [179.9, 85],
        ],
        interactive,
      });
      mapRef.current = map;
      const inset = navigationInsetRef.current;
      applyNavigationInset(container, inset);
      applyChromeClasses(container, largeZoomRef.current, controlsHiddenRef.current, !interactive);
      if (interactive) map.addControl(new maplibre.NavigationControl({ showCompass: false }), inset ? "bottom-right" : "top-left");
      const reportBounds = (idle = false) => {
        const bounds = map?.getBounds();
        if (bounds && map && idle) {
          const value = {
            southWest: { longitude: bounds.getWest(), latitude: bounds.getSouth() },
            northEast: { longitude: bounds.getEast(), latitude: bounds.getNorth() },
          };
          const center = map.getCenter();
          onMapIdleRef.current?.(value, map.getZoom(), {
            longitude: center.lng,
            latitude: center.lat,
            bearing: map.getBearing(),
            pitch: map.getPitch(),
          });
        }
        const selected = markersDataRef.current.find((marker) => marker.id === selectedMarkerIdRef.current);
        if (map && selected) {
          const shown = displayRef.current.get(selected.id) ?? selected.coordinate;
          const point = map.project([shown.longitude, shown.latitude]);
          onMarkerPositionChangeRef.current?.({ x: point.x, y: point.y });
        }
      };
      map.on("load", () => {
        setMapReady(true);
        onReadyRef.current?.();
        reportBounds(true);
      });
      map.on("movestart", (event: { originalEvent?: Event }) => {
        if (event.originalEvent) onUserMoveRef.current?.(true);
      });
      map.on("moveend", () => {
        reportBounds(true);
        onUserMoveRef.current?.(false);
      });
      map.on("move", () => reportBounds());
      map.on("click", (event) => {
        onMapPressRef.current?.({
          longitude: event.lngLat.lng,
          latitude: event.lngLat.lat,
        });
      });
    });

    return () => {
      cancelled = true;
      mapRef.current = null;
      setMapReady(false);
      markersRef.current.forEach(({ marker }) => marker.remove());
      markersRef.current.clear();
      map?.remove();
    };
  }, [center.latitude, center.longitude, interactive, styleUrl, zoom]);

  useEffect(() => {
    navigationInsetRef.current = navigationInset;
    largeZoomRef.current = largeZoomControls;
    controlsHiddenRef.current = controlsHidden;
    const container = hostRef.current as unknown as HTMLElement | null;
    applyNavigationInset(container, navigationInset);
    applyChromeClasses(container, largeZoomControls, controlsHidden, !interactive);
  }, [controlsHidden, interactive, largeZoomControls, navigationInset]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !focus) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if ("panBy" in focus) {
      map.panBy([-focus.panBy.x, -focus.panBy.y], { duration: reduce ? 0 : focus.duration ?? 200 });
      return;
    }
    map.easeTo({
      center: [focus.longitude, focus.latitude],
      zoom: focus.zoom ?? Math.max(map.getZoom(), 14),
      bearing: focus.bearing,
      pitch: focus.pitch,
      duration: reduce ? 0 : focus.duration ?? 600,
    });
  }, [focus, mapReady]);

  useEffect(() => {
    onMarkerPressRef.current = onMarkerPress;
  }, [onMarkerPress]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const marker = markers.length === 1 ? markers[0] : markers.find((item) => item.tourHighlight);
    if (!marker) return;
    const publish = () => {
      const { longitude, latitude } = marker.coordinate;
      const point = map.project([longitude, latitude]);
      onPinPointRef.current?.({ x: point.x, y: point.y });
    };
    publish();
    map.on("moveend", publish);
    map.on("resize", publish);
    return () => {
      map.off("moveend", publish);
      map.off("resize", publish);
    };
  }, [markers, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const index = createMarkerIndex(markers);
    spreadRef.current = null;
    const byId = new globalThis.Map(markers.map((marker) => [marker.id, marker]));
    let cancelled = false;
    let detach = () => {};
    void import("maplibre-gl").then((maplibre) => {
      if (cancelled || mapRef.current !== map) return;
      const draw = () => {
        if (cancelled || mapRef.current !== map) return;
        const previous = markersRef.current;
        const drawn = new globalThis.Map<string, DrawnMarker>();
        const bounds = map.getBounds();
        const zoom = map.getZoom();
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const features = index.getClusters([bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()], Math.floor(zoom));
        const shown = new globalThis.Map<string, { longitude: number; latitude: number }>();
        const drawPin = (item: MapMarker) => {
          const key = JSON.stringify(["pin", item, reduceMotion]);
          const existing = previous.get(key);
          drawn.set(key, existing ?? {
            marker: createWebMarker(maplibre, map, item, (id, point) => onMarkerPressRef.current?.(id, point), reduceMotion),
          });
        };
        for (const feature of features) {
          const [longitude, latitude] = feature.geometry.coordinates;
          if (!isClusterFeature(feature)) {
            const item = byId.get(feature.properties.markerId);
            if (!item || longitude == null || latitude == null) continue;
            shown.set(item.id, { longitude, latitude });
            drawPin(item);
            continue;
          }
          const clusterId = feature.properties.cluster_id;
          if (spreadRef.current === clusterId && longitude != null && latitude != null) {
            const leaves = index.getLeaves(clusterId, Number.POSITIVE_INFINITY);
            const origin = map.project([longitude, latitude]);
            spiderOffsets(leaves.length).forEach((offset, leafIndex) => {
              const leaf = leaves[leafIndex];
              const item = leaf ? byId.get(leaf.properties.markerId) : undefined;
              if (!item) return;
              const placed = map.unproject([origin.x + offset.x, origin.y + offset.y]);
              shown.set(item.id, { longitude: placed.lng, latitude: placed.lat });
              drawPin({ ...item, coordinate: { longitude: placed.lng, latitude: placed.lat } });
            });
            continue;
          }
          if (longitude == null || latitude == null) continue;
          const { events, incidents } = feature.properties;
          const group = clusterGroup(events, incidents);
          const count = events + incidents;
          const colors = clusterColors(group);
          const cluster = {
            longitude,
            latitude,
            count,
            fill: colors.fill,
            text: colors.text,
            label: t(`discover.cluster.${group}`, { count }),
          };
          const onPress = () => {
            const target = clusterTarget(index, clusterId, map.getZoom());
            if (target.type === "zoom") {
              spreadRef.current = null;
              const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
              map.fitBounds([[target.bounds[0], target.bounds[1]], [target.bounds[2], target.bounds[3]]], {
                padding: 80,
                maxZoom: target.zoom,
                duration: reduce ? 0 : 500,
              });
              return;
            }
            spreadRef.current = clusterId;
            draw();
          };
          const key = JSON.stringify(["cluster", clusterId, cluster]);
          let entry = previous.get(key);
          if (!entry) {
            entry = { marker: createClusterMarker(maplibre, map, cluster, () => entry?.onPress?.()) };
          }
          entry.onPress = onPress;
          drawn.set(key, entry);
        }
        previous.forEach(({ marker }, key) => {
          if (!drawn.has(key)) marker.remove();
        });
        displayRef.current = shown;
        markersRef.current = drawn;
      };
      const clearSpider = () => {
        if (spreadRef.current == null) return;
        spreadRef.current = null;
        draw();
      };
      draw();
      map.on("moveend", draw);
      map.on("click", clearSpider);
      detach = () => {
        map.off("moveend", draw);
        map.off("click", clearSpider);
      };
    });
    return () => {
      cancelled = true;
      detach();
    };
    // `markers` is read from this render. `signature` changes only when the marker data does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i18n.language, mapReady, signature, t]);

  return <View ref={hostRef} style={styles.map} />;
}

function applyChromeClasses(container: HTMLElement | null, largeZoom: boolean, hidden: boolean, backdrop: boolean) {
  if (!container) return;
  container.classList.toggle("happengo-zoom-large", largeZoom);
  container.classList.toggle("happengo-chrome-hidden", hidden);
  container.classList.toggle("happengo-map-backdrop", backdrop);
}

function applyNavigationInset(container: HTMLElement | null, inset: HappengoMapProps["navigationInset"]) {
  if (!container) return;
  if (!inset) {
    container.classList.remove("happengo-nav-inset");
    return;
  }
  container.classList.add("happengo-nav-inset");
  container.style.setProperty("--happengo-nav-bottom", `${inset.bottom}px`);
  container.style.setProperty("--happengo-nav-right", `${inset.right}px`);
}

const styles = StyleSheet.create({
  map: { flex: 1 },
});
