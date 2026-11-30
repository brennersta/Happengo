import type { Map as MapLibreMap, Marker as MapLibreMarker } from "maplibre-gl";
import type { HappengoMapProps, MapMarker } from "./types";
import { centeredAuraPosition, EVENT_MARKER_COLOR, INCIDENT_MARKER_COLOR, incidentMarkerSymbol, LIVE_AURA_COLOR, LIVE_AURA_SIZE, liveAuraMode, MARKER_PIN_SIZE, MARKER_STROKE_COLOR } from "./markerStyle";

type MapLibreModule = typeof import("maplibre-gl");

const markerWidth = 36;
const markerHeight = 46;
const pinLeft = 5;
const rotatedTipInset = 18.3848;

export function createWebMarker(
  maplibre: MapLibreModule,
  map: MapLibreMap,
  item: MapMarker,
  onMarkerPress: HappengoMapProps["onMarkerPress"],
  reduceMotion: boolean,
  documentRef: Pick<Document, "createElement"> = document,
): MapLibreMarker {
  const element = documentRef.createElement("button");
  element.type = "button";
  const tag = item.tagLabel || item.mainTag;
  element.setAttribute("aria-label", `${item.title}${tag ? `, ${tag}` : ""}${item.happeningNow ? ", happening now" : ""}`);
  element.title = item.title;
  element.addEventListener("click", (event) => {
    event.stopPropagation();
    event.stopImmediatePropagation();
    const point = map.project([item.coordinate.longitude, item.coordinate.latitude]);
    onMarkerPress?.(item.id, { x: point.x, y: point.y });
  });
  element.style.cssText = `width:${markerWidth}px;height:${markerHeight}px;padding:0;border:0;background:transparent;cursor:pointer;`;

  const wrapper = documentRef.createElement("span");
  wrapper.style.cssText = `display:block;position:relative;width:${markerWidth}px;height:${markerHeight}px;`;
  const aura = documentRef.createElement("span");
  const pinTop = markerHeight - rotatedTipInset - MARKER_PIN_SIZE / 2;
  const auraPosition = centeredAuraPosition(pinLeft, pinTop);
  aura.style.cssText = `position:absolute;left:${auraPosition.left}px;top:${auraPosition.top}px;width:${LIVE_AURA_SIZE}px;height:${LIVE_AURA_SIZE}px;border-radius:50%;pointer-events:none;`;
  const pin = documentRef.createElement("span");
  const pinColor = item.kind === "incident" ? INCIDENT_MARKER_COLOR : EVENT_MARKER_COLOR;
  pin.style.cssText = `position:absolute;left:${pinLeft}px;top:${pinTop}px;width:${MARKER_PIN_SIZE}px;height:${MARKER_PIN_SIZE}px;box-sizing:border-box;background:${pinColor};border:2px solid ${MARKER_STROKE_COLOR};border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 2px 6px rgba(0,0,0,.28);pointer-events:none;`;
  if (item.kind === "incident") {
    const symbol = documentRef.createElement("span");
    symbol.textContent = incidentMarkerSymbol(item.incidentCategory);
    symbol.style.cssText = `position:absolute;left:0;top:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;transform:rotate(45deg);font-size:12px;color:${MARKER_STROKE_COLOR};`;
    pin.append(symbol);
  }
  wrapper.append(aura, pin);
  element.append(wrapper);

  if (liveAuraMode(item.happeningNow, reduceMotion) === "pulse") {
    aura.animate(
      [{ boxShadow: `0 0 0 0 ${LIVE_AURA_COLOR}73` }, { boxShadow: `0 0 0 12px ${LIVE_AURA_COLOR}00` }],
      { duration: 1600, iterations: Infinity },
    );
  } else if (item.happeningNow) {
    aura.style.boxShadow = `0 0 0 4px ${LIVE_AURA_COLOR}59`;
  }

  return new maplibre.Marker({ element, anchor: "bottom" })
    .setLngLat([item.coordinate.longitude, item.coordinate.latitude])
    .addTo(map);
}

export function createClusterMarker(
  maplibre: MapLibreModule,
  map: MapLibreMap,
  cluster: { longitude: number; latitude: number; count: number; fill: string; text: string; label: string },
  onPress: () => void,
  documentRef: Pick<Document, "createElement"> = document,
): MapLibreMarker {
  const size = Math.min(52, 34 + Math.min(cluster.count, 12));
  const element = documentRef.createElement("button");
  element.type = "button";
  element.setAttribute("aria-label", cluster.label);
  element.dataset.cluster = "true";
  element.title = cluster.label;
  element.addEventListener("click", (event) => {
    event.stopPropagation();
    event.stopImmediatePropagation();
    onPress();
  });
  element.style.cssText = `width:${size}px;height:${size}px;padding:0;border:2px solid ${MARKER_STROKE_COLOR};border-radius:50%;background:${cluster.fill};color:${cluster.text};font:800 14px/1 sans-serif;box-shadow:0 2px 6px rgba(0,0,0,.28);cursor:pointer;`;
  element.textContent = String(cluster.count);
  return new maplibre.Marker({ element, anchor: "center" })
    .setLngLat([cluster.longitude, cluster.latitude])
    .addTo(map);
}
