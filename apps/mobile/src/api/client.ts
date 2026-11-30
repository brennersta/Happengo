import { createApiClient } from "@happengo/api-client";
import { auth, bearerAuthMiddleware } from "@/auth";
import { isDemoBuild } from "@/mocks/config";

const baseUrl = isDemoBuild()
  ? "http://localhost:5080"
  : process.env.EXPO_PUBLIC_API_URL?.trim()
    || (__DEV__ ? "http://localhost:5080" : "https://api.happengo.app");

export const { fetchClient, query } = createApiClient({
  baseUrl,
  // Resolve fetch on each call so the demo patch can replace global fetch after startup.
  fetch: (input, init) => globalThis.fetch(input, init),
  middleware: [bearerAuthMiddleware(() => auth.getAccessToken())],
});
