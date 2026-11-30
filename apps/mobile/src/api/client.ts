import { createApiClient } from "@happengo/api-client";
import { auth, bearerAuthMiddleware } from "@/auth";
import { isDemoBuild } from "@/mocks/config";
import { getSessionVersion } from "@/auth/auth0";
import { unauthorizedMiddleware } from "@/auth/middleware";
import { signInPrompt } from "@/auth/signInPrompt";

const baseUrl = isDemoBuild()
  ? "http://localhost:5080"
  : process.env.EXPO_PUBLIC_API_URL?.trim()
    || (__DEV__ ? "http://localhost:5080" : "https://api.happengo.app");

export const { fetchClient, query } = createApiClient({
  baseUrl,
  // Resolve fetch on each call so the demo patch can replace global fetch after startup.
  fetch: (input, init) => globalThis.fetch(input, init),
  middleware: [
    unauthorizedMiddleware(getSessionVersion, async () => {
      if (isDemoBuild()) return;
      const invalidatedVersion = getSessionVersion() + 1;
      await auth.signOut().catch(() => {
        // The in-memory session is cleared even if secure storage is unavailable.
      });
      if (getSessionVersion() === invalidatedVersion) signInPrompt.setOpen(true);
    }),
    bearerAuthMiddleware(() => auth.getAccessToken()),
  ],
});
