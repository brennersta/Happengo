export const CONTACT_EMAIL = "contato@happengo.app";

export function contactMailto(subject?: string) {
  return `mailto:${CONTACT_EMAIL}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`;
}
