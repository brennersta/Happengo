import { Platform } from "react-native";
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

const transport: Pick<Parameters<typeof createApiClient>[0], "baseUrl" | "fetch"> = {
  baseUrl,
  // Resolve fetch on each call so the demo patch can replace global fetch after startup.
  fetch: (input, init) => globalThis.fetch(input, init),
};
const bearer = bearerAuthMiddleware(() => auth.getAccessToken());

// A receipt failure must not invalidate an otherwise usable session or interrupt the UI.
export const eventViewClient = createApiClient({ ...transport, middleware: [bearer] }).fetchClient;

export const { fetchClient, query } = createApiClient({
  ...transport,
  middleware: [
    unauthorizedMiddleware(getSessionVersion, async (sentBearer) => {
      if (isDemoBuild()) return;
      if (Platform.OS === "web" && !sentBearer) {
        // A temporarily unavailable refresh may leave this request anonymous.
        signInPrompt.setOpen(true);
        return;
      }
      const invalidatedVersion = getSessionVersion() + 1;
      await auth.signOut().catch(() => {
        // The in-memory session is cleared even if secure storage is unavailable.
      });
      if (getSessionVersion() === invalidatedVersion) signInPrompt.setOpen(true);
    }),
    bearer,
  ],
});
