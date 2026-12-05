import { webSecurityHeaders } from "./web-security-headers.mjs";

const apiOrigin = "https://api.happengo.app";
const eventPath = /^\/events\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/i;

export const previewCrawlerAgents = Object.freeze([
  "WhatsApp", "facebookexternalhit", "Facebot", "Twitterbot", "TelegramBot",
  "Slackbot", "LinkedInBot", "Discordbot", "Googlebot", "bingbot", "Applebot",
  "SkypeUriPreview", "Pinterest", "Pinterestbot", "redditbot", "Signal", "LinkPresentation",
]);

const crawlerPattern = new RegExp(
  `(?:^|[^a-z0-9])(?:${previewCrawlerAgents.join("|")})(?=$|[^a-z0-9])`, "i",
);
export const isPreviewCrawler = (agent) => crawlerPattern.test(agent ?? "");

function escapeAttribute(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

export async function eventPreviewTags(url, fetchEvent = fetch) {
  const match = eventPath.exec(url.pathname);
  if (!match || url.searchParams.has("shareToken")) return null;

  // Fetch as an anonymous visitor. Never forward cookies, authorization, or share tokens.
  const response = await fetchEvent(`${apiOrigin}/v1/events/${match[1].toLowerCase()}`, {
    redirect: "manual", signal: AbortSignal.timeout(1500),
  });
  if (!response.ok) return null;
  const event = await response.json();
  if (event.visibility !== "public" || !event.title || !event.startAt) return null;
  const date = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "long", timeStyle: "short", hourCycle: "h23", timeZone: event.timeZoneId,
  }).format(new Date(event.startAt));
  const canonical = `https://happengo.app/events/${match[1].toLowerCase()}`;
  const image = typeof event.coverPhotoUrl === "string" && event.coverPhotoUrl.startsWith("https://")
    ? event.coverPhotoUrl : "https://happengo.app/icon-512.png";
  const tags = {
    "og:type": "website", "og:site_name": "Happengo", "og:title": event.title,
    "og:description": date, "og:url": canonical, "og:image": image, "og:image:secure_url": image,
  };
  return Object.entries(tags).map(([property, value]) =>
    `<meta property="${property}" content="${escapeAttribute(value)}">`).join("\n");
}

// The export embeds the same configuration used by the static Pages headers.
const securityHeaders = webSecurityHeaders();

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    const match = eventPath.exec(url.pathname);
    if (!match || !["GET", "HEAD"].includes(request.method)) {
      const response = withSecurityHeaders(await env.ASSETS.fetch(request));
      if (url.pathname.startsWith("/events/")) response.headers.append("Vary", "User-Agent");
      return response;
    }

    const root = new URL("/", url);
    // Serve the same SPA shell even if the asset binding's fallback is disabled.
    const crawler = isPreviewCrawler(request.headers.get("User-Agent"));
    const hasShareToken = url.searchParams.has("shareToken");
    const preview = request.method === "GET" && crawler && !hasShareToken;
    const headers = new Headers(request.headers);
    if (preview) {
      // A crawler needs a body even if it already has the generic shell cached.
      headers.delete("If-None-Match");
      headers.delete("If-Modified-Since");
    }
    const asset = withSecurityHeaders(await env.ASSETS.fetch(new Request(root, {
      method: request.method, headers,
    })));
    asset.headers.append("Vary", "User-Agent");
    if (crawler && hasShareToken) asset.headers.set("Cache-Control", "no-store");
    if (!preview || !asset.ok || !asset.headers.get("content-type")?.includes("text/html")) return asset;

    let tags;
    try {
      const cache = globalThis.caches?.default;
      const key = new Request(`https://happengo.app/events/${match[1].toLowerCase()}`);
      const cached = await cache?.match(key);
      tags = cached ? await cached.text() : await eventPreviewTags(url);
      if (tags && cache && !cached) {
        context.waitUntil(cache.put(key, new Response(tags, {
          headers: { "Cache-Control": "public, max-age=300" },
        })).catch(() => {}));
      }
    } catch {
      tags = null;
    }
    // Crawler failures are retried on the next visit. The cache stores only public metadata.
    asset.headers.set("Cache-Control", "no-store");
    if (!tags) return asset;
    asset.headers.delete("ETag");
    asset.headers.delete("Content-Length");
    return new HTMLRewriter().on("head", { element: (head) => head.append(tags, { html: true }) })
      .transform(asset);
  },
};

function withSecurityHeaders(asset) {
  const response = new Response(asset.body, asset);
  for (const [name, value] of Object.entries(securityHeaders)) response.headers.set(name, value);
  return response;
}
