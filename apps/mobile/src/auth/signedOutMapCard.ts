import { phoneLayoutWidth } from "@/map/discoverChrome";

/** Clears the floating tab pill (its bottom offset plus its height). */
export const signedOutTabClearance = 96;

/** Desktop signed-out card width. */
export const signedOutDialogWidth = 400;

export type SignedOutCardPlacement = "sheet" | "dialog";

/**
 * Phones anchor the card above the tab bar. Wider layouts centre a 400px popup.
 * The phone breakpoint matches the Discover map chrome.
 */
export function signedOutCardPlacement(width: number): SignedOutCardPlacement {
  return width >= phoneLayoutWidth ? "dialog" : "sheet";
}
