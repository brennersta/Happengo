const productionOrigin = "https://happengo.app";

export function eventShareUrl({
  id, visibility, token, override, webOrigin, basePath = "",
}: {
  id: string;
  visibility: "public" | "unlisted" | "friends_only";
  token?: string;
  override?: string;
  webOrigin?: string;
  basePath?: string;
}): string {
  const origin = (override?.trim() || (webOrigin ? webOrigin + basePath : productionOrigin)).replace(/\/+$/, "");
  const url = new URL(`${origin}/events/${encodeURIComponent(id)}`);
  if (visibility === "unlisted") {
    if (!token) throw new Error("Missing unlisted share token");
    url.searchParams.set("shareToken", token);
  }
  return url.href;
}
