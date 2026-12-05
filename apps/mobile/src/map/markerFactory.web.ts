import { tourEntrance } from "@/tour/tourEntrance";
import { tourPreviewColors } from "@/tour/tourPreviewColors";
import type { Map as MapLibreMap, Marker as MapLibreMarker } from "maplibre-gl";
import type { HappengoMapProps, MapMarker } from "./types";
import { centeredAuraPosition, EVENT_MARKER_COLOR, INCIDENT_MARKER_COLOR, LIVE_AURA_COLOR, LIVE_AURA_SIZE, liveAuraMode, MARKER_PIN_SIZE, MARKER_STROKE_COLOR, PIN_DOT_COLOR, PIN_DOT_SIZE } from "./markerStyle";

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
  if (item.tourMarker) element.setAttribute("data-tour-marker", "true");
  if (item.tourEntranceAt != null) element.setAttribute("data-tour-entrance", "true");
  if (item.tourHighlight) element.setAttribute("data-tour-highlight", "true");
  const tag = item.tagLabel || item.mainTag;
  element.setAttribute("aria-label", `${item.title}${tag ? `, ${tag}` : ""}${item.happeningNow ? ", happening now" : ""}${item.verifiedLabel ? `, ${item.verifiedLabel}` : ""}`);
  if (item.placeLabel) element.setAttribute("aria-label", `${item.title}, ${item.placeLabel}`);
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
  pin.setAttribute("data-marker-pin", "true");
  const pinColor = item.tourMarker ? tourPreviewColors.coral : item.kind === "incident" ? INCIDENT_MARKER_COLOR : EVENT_MARKER_COLOR;
  pin.style.cssText = `position:absolute;left:${pinLeft}px;top:${pinTop}px;width:${MARKER_PIN_SIZE}px;height:${MARKER_PIN_SIZE}px;box-sizing:border-box;background:${pinColor};border:2px solid ${MARKER_STROKE_COLOR};border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 2px 6px rgba(0,0,0,.28);pointer-events:none;`;
  const dot = documentRef.createElement("span");
  const dotInset = (MARKER_PIN_SIZE - PIN_DOT_SIZE) / 2;
  dot.style.cssText = `position:absolute;left:${dotInset}px;top:${dotInset}px;width:${PIN_DOT_SIZE}px;height:${PIN_DOT_SIZE}px;border-radius:50%;background:${PIN_DOT_COLOR};pointer-events:none;`;
  pin.append(dot);
  wrapper.append(aura, pin);
  if (item.placeCount) {
    const badge = documentRef.createElement("span");
    badge.setAttribute("data-place-count", String(item.placeCount));
    badge.setAttribute("aria-hidden", "true");
    badge.textContent = String(item.placeCount);
    badge.style.cssText = "position:absolute;top:3px;left:0;min-width:18px;height:18px;padding:0 3px;box-sizing:border-box;border-radius:9px;background:#fff;color:#14213d;font:800 14px/18px sans-serif;text-align:center;pointer-events:none;";
    wrapper.append(badge);
  }
  if (item.verifiedLabel) {
    const check = documentRef.createElement("span");
    check.textContent = "✓";
    check.style.cssText = "position:absolute;top:3px;right:2px;width:14px;height:14px;border-radius:50%;background:#fff;color:#16455d;font:700 12px/14px sans-serif;text-align:center;pointer-events:none;";
    wrapper.append(check);
  }
  element.append(wrapper);

  const auraColor = item.tourMarker ? pinColor : item.tourPulse ? EVENT_MARKER_COLOR : LIVE_AURA_COLOR;
  if (item.tourEntranceAt != null) {
    const elapsed = Math.max(0, Date.now() - item.tourEntranceAt);
    const { pinDuration, rippleDuration } = tourEntrance;
    if (item.tourEntranceAt && !reduceMotion && elapsed < pinDuration + rippleDuration) {
      if (elapsed < pinDuration) {
        wrapper.style.transformOrigin = "center bottom";
        wrapper.animate([
          { transform: "scale(.78)", opacity: 0 },
          { transform: "scale(1)", opacity: 1 },
        ], { duration: pinDuration, delay: -elapsed, easing: "ease-out" });
      }
      aura.style.border = `2px solid ${pinColor}`;
      aura.style.boxSizing = "border-box";
      aura.style.opacity = "0";
      aura.animate([
        { transform: "scale(1)", opacity: 0.42 },
        { transform: "scale(1.75)", opacity: 0 },
      ], { duration: rippleDuration, delay: pinDuration - elapsed, easing: "ease-out" });
    }
  } else if (item.tourHighlight && item.tourPulse && !reduceMotion) {
    wrapper.style.transformOrigin = "center bottom";
    wrapper.animate([
      { transform: "scale(1)", offset: 0 },
      { transform: "scale(1.14)", offset: 0.55 },
      { transform: "scale(1)", offset: 1 },
    ], { duration: 1500, iterations: Infinity, easing: "ease-in-out" });
    aura.animate([
      { boxShadow: `0 0 0 0 ${auraColor}00`, offset: 0 },
      { boxShadow: `0 0 0 0 ${auraColor}85`, offset: 0.4 },
      { boxShadow: `0 0 0 15px ${auraColor}00`, offset: 1 },
    ], { duration: 1500, iterations: Infinity });
  } else if (liveAuraMode(item.happeningNow || item.tourPulse, reduceMotion) === "pulse") {
    aura.animate(
      [{ boxShadow: `0 0 0 0 ${auraColor}73` }, { boxShadow: `0 0 0 12px ${auraColor}00` }],
      { duration: 1600, iterations: item.tourPulse && !item.tourMarker ? 3 : Infinity },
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
