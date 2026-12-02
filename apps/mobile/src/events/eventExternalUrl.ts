export function parseEventExternalUrl(value: string) {
  const input = value.trim();
  if (input.length > 300 || !/^https:\/\/[^/]/i.test(input) || /[\s\\\p{Cc}]/u.test(input)) return null;
  try {
    const url = new URL(input);
    const host = url.hostname.replace(/\.$/, "");
    const authority = input.slice("https://".length).split(/[/?#]/, 1)[0];
    if (authority?.includes("@") || url.username || url.password || url.protocol !== "https:" ||
      !host.includes(".") || host.endsWith(".localhost") || host.endsWith(".local") ||
      /^[\d.]+$/.test(host) || url.href.length > 300) return null;
    return url;
  } catch {
    return null;
  }
}
