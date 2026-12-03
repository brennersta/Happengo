type BrowserShare = Partial<Pick<Navigator, "share" | "canShare">>;

export async function shareOnWeb(browser: BrowserShare, data: ShareData | null, copy: () => Promise<void>) {
  if (data && typeof browser.share === "function" && (typeof browser.canShare !== "function" || browser.canShare(data))) {
    try {
      await browser.share(data);
      return "shared";
    } catch (error) {
      if (typeof error === "object" && error !== null && "name" in error && error.name === "AbortError") return "cancelled";
    }
  }
  await copy();
  return "copied";
}
