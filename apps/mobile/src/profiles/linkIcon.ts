export function linkIcon(host: string) {
  const matches = (base: string) => host === base || host.endsWith(`.${base}`);
  if (matches("instagram.com")) return "logo-instagram";
  if (matches("x.com") || matches("twitter.com")) return "logo-twitter";
  if (matches("tiktok.com")) return "logo-tiktok";
  if (matches("facebook.com")) return "logo-facebook";
  if (matches("youtube.com") || matches("youtu.be")) return "logo-youtube";
  return "open-outline";
}
