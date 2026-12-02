import type { Middleware } from "openapi-fetch";

export function unauthorizedMiddleware(
  getSessionVersion: () => number,
  onUnauthorized: (sentBearer: boolean) => Promise<void>,
): Middleware {
  const sessions = new WeakMap<Request, number>();
  return {
    onRequest({ request }) {
      sessions.set(request, getSessionVersion());
    },
    async onResponse({ request, response }) {
      if (response.status === 401 && sessions.get(request) === getSessionVersion()) {
        await onUnauthorized(request.headers.get("Authorization")?.startsWith("Bearer ") === true);
      }
    },
  };
}

export function bearerAuthMiddleware(
  getAccessToken: () => Promise<string | null>,
): Middleware {
  return {
    async onRequest({ request }) {
      const token = await getAccessToken();
      if (token) {
        request.headers.set("Authorization", `Bearer ${token}`);
      }
      return request;
    },
  };
}
