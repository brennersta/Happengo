import type { AuthTokens } from "./types";
import type { RefreshTokenStore } from "./memoryRefreshTokenStore";

export function createTokenManager(options: {
  store: RefreshTokenStore;
  refresh: (refreshToken: string) => Promise<AuthTokens>;
  onIdToken?: (idToken: string) => void;
  withLock?: <T>(work: () => Promise<T>) => Promise<T>;
  onSessionLost?: () => void;
  now?: () => number;
  refreshSkewMs?: number;
}) {
  const now = options.now ?? Date.now;
  const refreshSkewMs = options.refreshSkewMs ?? 60_000;
  let activeTokens: AuthTokens | null = null;
  let refreshing: Promise<string | null> | null = null;
  let generation = 0;

  const lock = options.withLock ?? ((work) => work());

  return {
    storageChanged(cleared: boolean) {
      activeTokens = null;
      if (cleared) {
        generation += 1;
        options.onSessionLost?.();
      }
    },

    async establishSession(tokens: AuthTokens): Promise<void> {
      const currentGeneration = ++generation;
      activeTokens = null;
      await lock(() => tokens.refreshToken ? options.store.set(tokens.refreshToken) : options.store.clear());
      if (currentGeneration !== generation) return;
      const { idToken, ...sessionTokens } = tokens;
      activeTokens = sessionTokens;
      if (idToken) options.onIdToken?.(idToken);
    },

    async getAccessToken(): Promise<string | null> {
      if (activeTokens && activeTokens.expiresAtEpochMs > now() + refreshSkewMs) {
        return activeTokens.accessToken;
      }
      if (refreshing) return refreshing;

      const currentGeneration = generation;
      const pending = lock(async () => {
        if (generation !== currentGeneration) return null;
        let token = await options.store.get();
        if (!token) return null;
        try {
          let refreshed;
          try {
            refreshed = await options.refresh(token);
          } catch (error) {
            if (!invalidGrant(error)) throw error;
            const latest = await options.store.get();
            if (!latest || latest === token) throw error;
            token = latest;
            refreshed = await options.refresh(token);
          }
          if (generation !== currentGeneration || await options.store.get() !== token) return null;
          const { idToken, ...sessionTokens } = refreshed;
          const nextToken = refreshed.refreshToken ?? token;
          if (nextToken !== token) await options.store.set(nextToken);
          if (generation !== currentGeneration) return null;
          activeTokens = { ...sessionTokens, refreshToken: nextToken };
          if (idToken) options.onIdToken?.(idToken);
          return activeTokens.accessToken;
        } catch (error) {
          if (invalidGrant(error) && generation === currentGeneration && await options.store.get() === token) {
            activeTokens = null;
            generation += 1;
            await options.store.clear();
            options.onSessionLost?.();
          }
          return null;
        }
      });
      refreshing = pending;
      try {
        return await pending;
      } finally {
        if (refreshing === pending) refreshing = null;
      }
    },

    async signOut(): Promise<void> {
      generation += 1;
      activeTokens = null;
      await lock(() => options.store.clear());
    },
  };
}


function invalidGrant(error: unknown) {
  return typeof error === "object" && error !== null && (
    ("code" in error && error.code === "invalid_grant") ||
    ("error" in error && error.error === "invalid_grant")
  );
}
