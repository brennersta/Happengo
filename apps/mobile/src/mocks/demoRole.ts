function option(name: string) {
  if (typeof window === "undefined") return null;
  try {
    const value = new URLSearchParams(window.location.search).get(name);
    if (value !== null) window.sessionStorage.setItem(name, value);
    return value ?? window.sessionStorage.getItem(name);
  } catch {
    return null;
  }
}

export function demoRole() {
  return option("demoRole");
}

export function demoSuspended() {
  return option("demoSuspended") === "1";
}

export function demoPhotoNow(now: Date) {
  return option("demoClock") === "after" ? new Date(now.getTime() + 72 * 3_600_000) : now;
}

export function demoWriteProblem(method: string, pathname: string) {
  return pathname.startsWith("/v1/") && !pathname.startsWith("/v1/moderation/") && demoSuspended()
    && !["GET", "HEAD", "OPTIONS", "DELETE"].includes(method)
    && !(method === "PUT" && pathname === "/v1/me/attendance-sharing")
    && !(method === "POST" && /^\/v1\/events\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/views$/i.test(pathname))
    ? { status: 403, code: "account_suspended", suspendedUntil: null }
    : null;
}
