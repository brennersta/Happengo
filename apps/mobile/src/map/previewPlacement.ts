import type { MapPoint } from "./types";

export function previewPlacement(
  pin: MapPoint, map: { width: number; height: number }, height: number, topInset: number, bottomInset: number, markerClearance = 7,
) {
  const width = Math.max(1, Math.min(350, map.width - 24));
  const bottomEdge = map.height - bottomInset;
  const maxHeight = Math.max(1, bottomEdge - topInset);
  const cardHeight = Math.min(height, maxHeight);
  const above = pin.y - cardHeight - markerClearance;
  const below = pin.y + 7;
  const opensAbove = above >= topInset || below + cardHeight > bottomEdge;
  const top = clamp(opensAbove ? above : below, topInset, bottomEdge - cardHeight);
  const left = clamp(pin.x - width / 2, 8, map.width - width - 8);
  const arrowLeft = left + clamp(pin.x - left - 7, 16, width - 30);
  const arrowTop = opensAbove ? top + cardHeight - 7 : top - 7;
  return { top, left, width, maxHeight, arrowLeft, arrowTop };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}
