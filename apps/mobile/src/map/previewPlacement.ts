import { MARKER_PIN_SIZE } from "./markerStyle";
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

const arrowHalfSize = 7;
const arrowReach = arrowHalfSize * Math.SQRT2;
export const previewPinHeight = MARKER_PIN_SIZE * Math.SQRT2;

export function livePreviewPlacement(
  pin: MapPoint, map: { width: number; height: number }, height: number, topInset: number, bottomInset: number,
) {
  const box = previewPlacement(pin, map, height, topInset, bottomInset);
  const bottomEdge = map.height - bottomInset;
  // The projected coordinate is the bottom tip of the pin.
  const pinHead = pin.y - previewPinHeight;
  const above = pinHead - height - arrowReach;
  const below = pin.y + arrowReach;
  const fitsAbove = above >= topInset - 0.75 && pinHead - arrowReach <= bottomEdge;
  const fitsBelow = below >= topInset && below + height <= bottomEdge;
  const targetY = topInset + height + arrowReach + previewPinHeight;
  const fits = height > 0 && height <= box.maxHeight;
  const panY = fits && !fitsAbove && !fitsBelow && targetY < map.height ? targetY - pin.y : 0;
  const showArrow = fits && (fitsAbove || fitsBelow);
  const top = fitsAbove ? Math.max(topInset, above) : fitsBelow ? below : box.top;
  return {
    top, left: box.left, width: box.width, maxHeight: box.maxHeight,
    arrowLeft: box.arrowLeft,
    arrowTop: (fitsAbove ? top + height : top) - arrowHalfSize,
    showArrow, arrowAboveCard: fitsBelow && !fitsAbove, panY,
  };
}
