import * as AuthSession from "expo-auth-session";
import { Platform } from "react-native";
import { refreshTokenStore } from "./refreshTokenStore";
import { observeRefreshToken, withRefreshLock } from "./refreshCoordination";
import { createTokenManager } from "./tokenManager";
import { loadAuth0Configuration, type Auth0Configuration } from "./auth0Config";
import { seedDisplayName } from "./seedDisplayName";
import type { AuthClient, AuthTokens } from "./types";

let discoveryPromise: Promise<AuthSession.DiscoveryDocument> | null = null;

export async function loadDiscovery(config = loadAuth0Configuration()): Promise<AuthSession.DiscoveryDocument> {
  if (!config) throw new Error("Auth0 is not configured.");
  if (!discoveryPromise) {
    discoveryPromise = AuthSession.fetchDiscoveryAsync(config.issuer.replace(/\/+$/, "")).catch((error: unknown) => {
      discoveryPromise = null;
      throw error;
    });
  }
  return discoveryPromise;
}

export async function exchangeAuthorizationCode(
  code: string,
  codeVerifier: string,
  redirectUri: string,
  config = loadAuth0Configuration(),
): Promise<AuthTokens> {
  if (!config) throw new Error("Auth0 is not configured.");
  const discovery = await loadDiscovery(config);
  const response = await AuthSession.exchangeCodeAsync({
    clientId: config.clientId,
    code,
    redirectUri,
    extraParams: { code_verifier: codeVerifier },
  }, discovery);
  return toAuthTokens(response, response.refreshToken ?? null);
}

async function refreshTokens(refreshToken: string, config = loadAuth0Configuration()): Promise<AuthTokens> {
  if (!config) throw new Error("Auth0 is not configured.");
  const discovery = await loadDiscovery(config);
  const response = await AuthSession.refreshAsync({
    clientId: config.clientId,
    refreshToken,
    scopes: config.scopes,
  }, discovery);
  return toAuthTokens(response, response.refreshToken ?? refreshToken);
}

function toAuthTokens(
  response: AuthSession.TokenResponse,
  refreshToken: string | null,
): AuthTokens {
  return {
    accessToken: response.accessToken,
    idToken: response.idToken,
    refreshToken,
    expiresAtEpochMs: Date.now() + (response.expiresIn ?? 300) * 1000,
  };
}

let sessionVersion = 0;
let seededVersion = -1;
const displayNameListeners = new Set<() => void>();

export function onDisplayNameSeeded(listener: () => void) {
  displayNameListeners.add(listener);
  return () => { displayNameListeners.delete(listener); };
}

function seedSessionName(idToken: string) {
  const version = sessionVersion;
  if (seededVersion === version) return;
  seededVersion = version;
  void import("@/api/client").then(({ fetchClient }) => seedDisplayName(idToken, {
    async read() {
      if (sessionVersion !== version) return undefined;
      const { data } = await fetchClient.GET("/v1/me");
      return data?.displayName;
    },
    async save(displayName) {
      if (sessionVersion !== version) return;
      const { response } = await fetchClient.PUT("/v1/me/display-name", { body: { displayName } });
      if (response.ok && sessionVersion === version) {
        displayNameListeners.forEach((listener) => listener());
      }
    },
  })).catch(() => {
    // The composer can collect a name even if the optional seeding request fails.
  });
}

const sessionListeners = new Set<() => void>();
export function onStoredSessionLost(listener: () => void) {
  sessionListeners.add(listener);
  return () => { sessionListeners.delete(listener); };
}

const manager = createTokenManager({
  store: refreshTokenStore,
  withLock: withRefreshLock,
  onSessionLost() {
    sessionVersion += 1;
    sessionListeners.forEach((listener) => listener());
  },
  refresh: (token) => refreshTokens(token),
  onIdToken: seedSessionName,
});

observeRefreshToken((cleared) => {
  if (!cleared) sessionVersion += 1;
  manager.storageChanged(cleared);
});

export const getSessionVersion = () => sessionVersion;

export const auth: AuthClient = {
  getAccessToken: manager.getAccessToken,
  establishSession(tokens) {
    sessionVersion += 1;
    return manager.establishSession(tokens);
  },
  signOut() {
    sessionVersion += 1;
    return manager.signOut();
  },
};

export function auth0RequestConfig(config: Auth0Configuration) {
  return {
    clientId: config.clientId,
    scopes: config.scopes,
    responseType: AuthSession.ResponseType.Code,
    usePKCE: true,
    redirectUri: Platform.OS === "web" && typeof window !== "undefined"
      ? new URL("/", window.location.href).href
      : "happengo://auth/callback",
    extraParams: config.extraParams,
  };
}
