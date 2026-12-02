import { createMemoryRefreshTokenStore } from "./memoryRefreshTokenStore";
import { createTokenManager } from "./tokenManager";

const now = 1_800_000_000_000;

test("returns a fresh access token without refreshing", async () => {
  const refresh = jest.fn();
  const manager = createTokenManager({ store: createMemoryRefreshTokenStore(), refresh, now: () => now });
  await manager.establishSession({ accessToken: "access", refreshToken: "refresh", expiresAtEpochMs: now + 300_000 });

  await expect(manager.getAccessToken()).resolves.toBe("access");
  expect(refresh).not.toHaveBeenCalled();
});

test("refreshes an expired access token and persists a rotated refresh token", async () => {
  const store = createMemoryRefreshTokenStore();
  await store.set("refresh-old");
  const manager = createTokenManager({
    store,
    refresh: async (token) => {
      expect(token).toBe("refresh-old");
      return { accessToken: "access-new", refreshToken: "refresh-new", expiresAtEpochMs: now + 300_000 };
    },
    now: () => now,
  });

  await expect(manager.getAccessToken()).resolves.toBe("access-new");
  await expect(store.get()).resolves.toBe("refresh-new");
});

test("shares concurrent refresh work", async () => {
  const store = createMemoryRefreshTokenStore();
  await store.set("refresh");
  let signalStarted!: () => void;
  const started = new Promise<void>((resolve) => { signalStarted = resolve; });
  let release!: (tokens: { accessToken: string; refreshToken: string; expiresAtEpochMs: number }) => void;
  const refresh = jest.fn(() => {
    signalStarted();
    return new Promise<{
    accessToken: string;
    refreshToken: string;
    expiresAtEpochMs: number;
    }>((resolve) => { release = resolve; });
  });
  const manager = createTokenManager({ store, refresh, now: () => now });

  const first = manager.getAccessToken();
  const second = manager.getAccessToken();
  await started;
  release({ accessToken: "access", refreshToken: "refresh-next", expiresAtEpochMs: now + 300_000 });

  await expect(Promise.all([first, second])).resolves.toEqual(["access", "access"]);
  expect(refresh).toHaveBeenCalledTimes(1);
});

test("sign out clears memory and persisted tokens", async () => {
  const store = createMemoryRefreshTokenStore();
  const manager = createTokenManager({ store, refresh: jest.fn(), now: () => now });
  await manager.establishSession({ accessToken: "access", refreshToken: "refresh", expiresAtEpochMs: now + 300_000 });

  await manager.signOut();

  await expect(manager.getAccessToken()).resolves.toBeNull();
  await expect(store.get()).resolves.toBeNull();
});

test.each([["invalid_grant", null], ["network_error", "refresh"]] as const)(
  "a %s refresh failure leaves the expected stored token",
  async (code, expected) => {
    const store = createMemoryRefreshTokenStore();
    await store.set("refresh");
    const onSessionLost = jest.fn();
    const manager = createTokenManager({ store, onSessionLost, refresh: async () => { throw { code }; } });
    await expect(manager.getAccessToken()).resolves.toBeNull();
    await expect(store.get()).resolves.toBe(expected);
    expect(onSessionLost).toHaveBeenCalledTimes(expected ? 0 : 1);
  },
);

test("two tabs lock before reading and refreshing the shared token", async () => {
  const store = createMemoryRefreshTokenStore();
  await store.set("initial");
  let previous: Promise<unknown> = Promise.resolve();
  function lock<T>(work: () => Promise<T>): Promise<T> {
    const next = previous.then(work);
    previous = next;
    return next;
  }
  const refresh = jest.fn(async (token: string) => ({ accessToken: "access", refreshToken: token + "-rotated", expiresAtEpochMs: now + 300_000 }));
  const first = createTokenManager({ store, refresh, withLock: lock, now: () => now });
  const second = createTokenManager({ store, refresh, withLock: lock, now: () => now });
  await expect(Promise.all([first.getAccessToken(), second.getAccessToken()])).resolves.toEqual(["access", "access"]);
  expect(refresh.mock.calls).toEqual([["initial"], ["initial-rotated"]]);
});

test("storage changes drop stale access tokens and a cross-tab clear signs out", async () => {
  const store = createMemoryRefreshTokenStore();
  const refresh = jest.fn(async () => ({ accessToken: "new-access", refreshToken: null, expiresAtEpochMs: now + 300_000 }));
  const onSessionLost = jest.fn();
  const manager = createTokenManager({ store, refresh, onSessionLost, now: () => now });
  const first = { accessToken: "previous", refreshToken: "previous", expiresAtEpochMs: now + 300_000 };
  await manager.establishSession(first);
  await manager.establishSession({ ...first, refreshToken: "switched" });
  await expect(store.get()).resolves.toBe("switched");
  await store.set("from-other-tab");
  manager.storageChanged(false);
  await expect(manager.getAccessToken()).resolves.toBe("new-access");
  expect(refresh).toHaveBeenCalledWith("from-other-tab");
  await store.clear();
  manager.storageChanged(true);
  await expect(manager.getAccessToken()).resolves.toBeNull();
  expect(onSessionLost).toHaveBeenCalledTimes(1);
});

test("invalid_grant retries once when another tab changed the stored token", async () => {
  const store = createMemoryRefreshTokenStore();
  await store.set("old");
  const refresh = jest.fn(async (token: string) => {
    if (token === "old") {
      await store.set("rotated");
      throw { code: "invalid_grant" };
    }
    return { accessToken: "restored", refreshToken: "latest", expiresAtEpochMs: now + 300_000 };
  });
  const manager = createTokenManager({ store, refresh, now: () => now });
  await expect(manager.getAccessToken()).resolves.toBe("restored");
  expect(refresh.mock.calls).toEqual([["old"], ["rotated"]]);
});
