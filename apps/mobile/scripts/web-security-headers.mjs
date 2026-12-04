// If enforcement blocks a production flow, set this to false and redeploy web.
export const CSP_ENFORCE = true;

export function webSecurityHeaders(env = {}) {
  const origin = (value) => new URL(value).origin;
  const auth = origin(`https://${env.EXPO_PUBLIC_AUTH0_DOMAIN || "login.happengo.app"}`);
  const api = origin(env.EXPO_PUBLIC_API_URL || "https://api.happengo.app");
  const map = origin((env.EXPO_PUBLIC_MAP_STYLE_URL || "https://tiles.openfreemap.org/styles/positron").replace("{key}", ""));
  const geocoder = origin(env.EXPO_PUBLIC_GEOCODER_URL || "https://photon.komoot.io");
  return {
    [CSP_ENFORCE ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only"]: [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      `form-action 'self' ${auth}`,
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      `connect-src 'self' blob: ${api} ${auth} ${map} ${geocoder} https://*.blob.core.windows.net`,
      `img-src 'self' data: blob: ${map} https://*.blob.core.windows.net`,
      "font-src 'self' data:",
      "child-src blob:",
      "worker-src 'self' blob:",
    ].join("; "),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(self)",
  };
}
