import { phoneLayoutWidth } from "@/map/discoverChrome";

/** Clears the floating tab pill (its bottom offset plus its height). */
export const mapPopupTabClearance = 96;

/** Desktop popup width. Tall pages use a side panel rather than a narrow dialog. */
export const mapPopupPanelWidth = 480;

export type MapPopupPlacement = "sheet" | "panel";

/** Phones use a bottom sheet. Wider layouts use a floating side panel. */
export function mapPopupPlacement(width: number): MapPopupPlacement {
  return width >= phoneLayoutWidth ? "panel" : "sheet";
}
