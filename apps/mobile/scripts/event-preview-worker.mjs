const apiOrigin = "https://api.happengo.app";
const eventPath = /^\/events\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/i;

function escapeAttribute(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

export async function eventPreviewTags(url, fetchEvent = fetch) {
  const match = eventPath.exec(url.pathname);
  if (!match || url.searchParams.has("shareToken")) return null;

  // Fetch as an anonymous visitor. Never forward cookies, authorization, or share tokens.
  const response = await fetchEvent(`${apiOrigin}/v1/events/${match[1]}`, {
    redirect: "manual", signal: AbortSignal.timeout(2500),
  });
  if (!response.ok) return null;
  const event = await response.json();
  if (event.visibility !== "public" || !event.title || !event.startAt) return null;
  const date = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "long", timeStyle: "short", timeZone: event.timeZoneId,
  }).format(new Date(event.startAt));
  const canonical = `https://happengo.app/events/${match[1]}`;
  const image = typeof event.coverPhotoUrl === "string" && event.coverPhotoUrl.startsWith("https://")
    ? event.coverPhotoUrl : "https://happengo.app/icon-512.png";
  const tags = {
    "og:type": "website", "og:site_name": "Happengo", "og:title": event.title,
    "og:description": date, "og:url": canonical, "og:image": image, "og:image:secure_url": image,
  };
  return Object.entries(tags).map(([property, value]) =>
    `<meta property="${property}" content="${escapeAttribute(value)}">`).join("\n");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isEventPage = request.method === "GET" && eventPath.test(url.pathname);
    if (!isEventPage) return env.ASSETS.fetch(request);

    const root = new URL("/", url);
    // Serve the same SPA shell even if the asset binding's fallback is disabled.
    const asset = await env.ASSETS.fetch(new Request(root, { method: "GET" }));
    if (!asset.ok || !asset.headers.get("content-type")?.includes("text/html")) return asset;
    let tags;
    try {
      tags = await eventPreviewTags(url);
    } catch {
      return asset;
    }
    if (!tags) return asset;
    const safeHeaders = new Headers(asset.headers);
    safeHeaders.set("Cache-Control", "no-store");
    safeHeaders.delete("ETag");
    safeHeaders.delete("Content-Length");
    return new HTMLRewriter().on("head", { element: (head) => head.append(tags, { html: true }) })
      .transform(new Response(asset.body, { status: asset.status, headers: safeHeaders }));
  },
};
