import { Platform, type DimensionValue } from "react-native";
import { wordmarkSize } from "@/brand/Wordmark";

export const tabBarOffset = 14;
export const tabPillPadding = 6;
export const tabIconSize = 18;
export const tabLabelHeight = 16;
export const tabItemGap = 2;
export const tabPillHeight = 4 * tabPillPadding + tabIconSize + tabLabelHeight + tabItemGap;
export const locateTabGap = 16;
export const locateControlBottom = tabBarOffset + tabPillHeight + locateTabGap;
export const locateControlHeight = 44;
export const zoomControlGap = 12;
/** Round controls stay clear of the screen edge, plus any safe-area inset. */
export const controlEdge = 20;
export const brandChipPaddingX = 10;
export const brandChipPaddingY = 6;

export type EdgeInsets = { top: number; right: number; bottom: number; left: number };

/** Pixel offset before the safe area. Web adds env() in CSS so it is not counted twice. */
export function zoomNavigationInset() {
  return {
    right: controlEdge,
    bottom: locateControlBottom + locateControlHeight + zoomControlGap,
  };
}

/** Phone map chrome starts below this width. Wider layouts keep the desktop header. */
export const phoneLayoutWidth = 768;

/** Fade while the map is moving. Inside the 150–200ms range from the phone spec. */
export const chromeHideDurationMs = 180;

/** Controls return this long after the map goes idle. */
export const chromeRevealDelayMs = 600;

export const phoneControlSize = 44;

/** Two 44px zoom buttons, border included in the box. */
export const phoneZoomControlHeight = phoneControlSize * 2;

export function chromeMotion(reduceMotion: boolean): { durationMs: number; translate: boolean } {
  return { durationMs: chromeHideDurationMs, translate: !reduceMotion };
}

/**
 * Phone chrome hides while the user is panning or zooming, then stays hidden
 * until the map has been idle for `chromeRevealDelayMs`. A focused search field
 * or an open sheet keeps it visible. `msSinceMoveEnd` is null before the first
 * gesture and again once the reveal wait has elapsed.
 */
export function discoverChromeHidden({
  mapInteracting,
  holdOpen,
  msSinceMoveEnd,
}: {
  mapInteracting: boolean;
  holdOpen: boolean;
  msSinceMoveEnd: number | null;
}): boolean {
  if (holdOpen) return false;
  if (mapInteracting) return true;
  if (msSinceMoveEnd == null) return false;
  return msSinceMoveEnd < chromeRevealDelayMs;
}

/** A dot on the phone filter button when the view is not the default (all + no filters). */
export function phoneFilterBadgeVisible(kind: "events" | "incidents" | "all", filters: { tags: readonly unknown[]; happeningNow: boolean; when: string }): boolean {
  return kind !== "all" || filters.tags.length > 0 || filters.happeningNow || filters.when !== "now";
}

/**
 * Bottom offsets for the phone stack. Locate sits above the tab bar, zoom sits
 * on top of locate, and the round Create / map-list buttons sit above zoom.
 * Native has no zoom control, so those buttons sit on top of locate instead.
 */
export function phoneMapChrome(hasZoomControls: boolean) {
  const locateBottom = locateControlBottom;
  const zoomBottom = zoomNavigationInset().bottom;
  const createBottom = hasZoomControls
    ? zoomBottom + phoneZoomControlHeight + zoomControlGap
    : locateBottom + phoneControlSize + zoomControlGap;
  const toggleBottom = createBottom + phoneControlSize + zoomControlGap;
  return {
    locateBottom,
    zoomBottom,
    zoomHeight: hasZoomControls ? phoneZoomControlHeight : 0,
    createBottom,
    toggleBottom,
    size: phoneControlSize,
  };
}

export function safeEdge(base: number, inset: number, side: "top" | "right" | "bottom" | "left"): DimensionValue {
  if (Platform.OS === "web") return `calc(${base}px + env(safe-area-inset-${side}, 0px))`;
  return base + inset;
}

/** Map/list toggle, filter button, and the gaps before Create. */
const iconClusterWidth = 80 + 8 + 42 + 8;

export function discoverCreateLabelFits(availableWidth: number, label: string) {
  const createWidth = 32 + Math.ceil(label.length * 8);
  return availableWidth >= iconClusterWidth + createWidth;
}

/** Full-width search stays readable; narrower rows collapse to the search icon. */
export function discoverSearchCollapsed(availableWidth: number) {
  return availableWidth < 200;
}

export function discoverFrame(screenWidth: number, insets: EdgeInsets, wide: boolean, showList: boolean) {
  const top = safeEdge(12, insets.top, "top");
  const left = safeEdge(12, insets.left, "left");
  const right = safeEdge(12, insets.right, "right");
  const brand = wordmarkSize(screenWidth);
  const chipWidth = brand.width + brandChipPaddingX * 2;
  const chipHeight = brand.height + brandChipPaddingY * 2;
  const toolbarLeft = wide ? safeEdge(12 + chipWidth + 12, insets.left, "left") : left;
  const toolbarTop = wide ? top : safeEdge(12 + chipHeight + 8, insets.top, "top");
  const toolbarRight = wide && showList ? 432 : right;
  return {
    top,
    left,
    right,
    chipWidth,
    chipHeight,
    toolbarLeft,
    toolbarTop,
    toolbarRight,
    contentWidth: Math.max(0, screenWidth - (12 + insets.left) - (wide && showList ? 432 : 12 + insets.right)),
    locateBottom: safeEdge(locateControlBottom, insets.bottom, "bottom"),
    locateRight: safeEdge(controlEdge, insets.right, "right"),
    zoom: zoomNavigationInset(),
  };
}
