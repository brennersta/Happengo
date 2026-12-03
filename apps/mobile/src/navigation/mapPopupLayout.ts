import { phoneLayoutWidth } from "@/map/discoverChrome";

/** Clears the floating tab pill (its bottom offset plus its height). */
export const mapPopupTabClearance = 96;

/** Desktop popup width. Tall pages use a side panel rather than a narrow dialog. */
export const mapPopupPanelWidth = 480;

export const desktopFormWidth = 1024;
export const mapPopupDialogWidths = { tour: 500, form: 920, detail: 720, admin: 800 } as const;
export type MapPopupDialog = keyof typeof mapPopupDialogWidths;
export type MapPopupPlacement = "sheet" | "panel" | "dialog";

/** Phones use a bottom sheet. Wider layouts use a floating side panel. */
export function mapPopupPlacement(width: number, web = false, dialog?: MapPopupDialog): MapPopupPlacement {
  if (web && dialog && width >= (dialog === "form" ? desktopFormWidth : phoneLayoutWidth)) return "dialog";
  return width >= phoneLayoutWidth ? "panel" : "sheet";
}
