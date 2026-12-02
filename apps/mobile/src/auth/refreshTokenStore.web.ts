import { createMemoryRefreshTokenStore } from "./memoryRefreshTokenStore";
import { mocksEnabled } from "@/mocks/config";
import type { RefreshTokenStore } from "./memoryRefreshTokenStore";

export const refreshTokenKey = "happengo.refreshToken";

export function createWebRefreshTokenStore(mode: string | undefined, getStorage = () => globalThis.localStorage): RefreshTokenStore {
  if (mode === "memory") return createMemoryRefreshTokenStore();
  let fallback: string | null = null;
  let failed = false;
  function access<T>(operation: (storage: Storage) => T, defaultValue: T): T {
    if (!failed) {
      try {
        return operation(getStorage());
      } catch {
        failed = true;
      }
    }
    return defaultValue;
  }
  return {
    async get() {
      return access((storage) => (fallback = storage.getItem(refreshTokenKey)), fallback);
    },
    async set(value) {
      fallback = value;
      access((storage) => storage.setItem(refreshTokenKey, value), undefined);
    },
    async clear() {
      fallback = null;
      access((storage) => storage.removeItem(refreshTokenKey), undefined);
    },
  };
}

const configuredMode = process.env.EXPO_PUBLIC_WEB_SESSION_STORAGE;
const mode = mocksEnabled() ? "memory" : configuredMode;
export const refreshTokenStore = createWebRefreshTokenStore(mode);

export function withRefreshLock<T>(work: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (mode === "memory" || typeof window === "undefined") return work();
  return locks ? locks.request(refreshTokenKey, work) : withStorageLease(work);
}

export function observeRefreshToken(listener: (cleared: boolean) => void) {
  if (mode === "memory" || typeof window === "undefined") return;
  window.addEventListener("storage", (event) => {
    if (event.key !== refreshTokenKey && event.key !== null) return;
    try {
      if (event.storageArea === window.localStorage) listener(event.newValue === null);
    } catch {
      // Browser storage is unavailable in this tab.
    }
  });
}


const leaseKey = "happengo.refreshLock";
const leaseDurationMs = 120_000;
const delay = (duration: number) => new Promise<void>((resolve) => setTimeout(resolve, duration));

async function withStorageLease<T>(work: () => Promise<T>): Promise<T> {
  const owner = `${Date.now()}-${Math.random()}`;
  let storage: Storage;
  try {
    storage = window.localStorage;
    for (;;) {
      const current = storage.getItem(leaseKey);
      if (!current || Number(current.split(":")[0]) <= Date.now()) {
        const claim = `${Date.now() + leaseDurationMs}:${owner}`;
        storage.setItem(leaseKey, claim);
        // Give a simultaneous claimant time to publish before using the token.
        await delay(50);
        if (storage.getItem(leaseKey) === claim) break;
      }
      await delay(100);
    }
  } catch {
    return work();
  }

  try {
    return await work();
  } finally {
    try {
      if (storage.getItem(leaseKey)?.endsWith(`:${owner}`)) storage.removeItem(leaseKey);
    } catch {
      // The lease expires if the browser blocks storage or the tab closes.
    }
  }
}
