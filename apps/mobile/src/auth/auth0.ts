import * as AuthSession from "expo-auth-session";
import { Platform } from "react-native";
import { refreshTokenStore } from "./refreshTokenStore";
import { createTokenManager } from "./tokenManager";
import { loadAuth0Configuration, type Auth0Configuration } from "./auth0Config";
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
    refreshToken,
    expiresAtEpochMs: Date.now() + (response.expiresIn ?? 300) * 1000,
  };
}

const manager = createTokenManager({
  store: refreshTokenStore,
  refresh: (token) => refreshTokens(token),
});

let sessionVersion = 0;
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
