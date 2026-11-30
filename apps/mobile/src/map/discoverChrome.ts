import { Platform, type DimensionValue } from "react-native";
import { wordmarkSize } from "@/brand/Wordmark";

/** Locate control clears the floating tab bar (bottom 14 plus the pill). */
export const locateControlBottom = 84;
export const locateControlHeight = 44;
export const zoomControlGap = 12;
export const controlEdge = 16;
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
