import { createWebRefreshTokenStore, refreshTokenKey } from "./refreshTokenStore.web";

function storageDouble() {
  const values = new Map<string, string>();
  return {
    getItem: jest.fn((key: string) => values.get(key) ?? null),
    setItem: jest.fn((key: string, value: string) => values.set(key, value)),
    removeItem: jest.fn((key: string) => values.delete(key)),
  } as unknown as Storage;
}

test.each([undefined, "local", "unrecognized"])("persists only the refresh token in mode %s", async (mode) => {
  const storage = storageDouble();
  const first = createWebRefreshTokenStore(mode, () => storage);
  const reopened = createWebRefreshTokenStore(mode, () => storage);
  await first.set("token");
  expect(storage.setItem).toHaveBeenCalledWith(refreshTokenKey, "token");
  await expect(reopened.get()).resolves.toBe("token");
  await reopened.clear();
  await expect(first.get()).resolves.toBeNull();
});

test("memory mode never accesses browser storage", async () => {
  const browser = jest.fn(storageDouble);
  const store = createWebRefreshTokenStore("memory", browser);
  await store.set("token");
  await expect(store.get()).resolves.toBe("token");
  await store.clear();
  await expect(store.get()).resolves.toBeNull();
  expect(browser).not.toHaveBeenCalled();
});

test("private mode storage failure falls back to memory", async () => {
  const browser = jest.fn(() => { throw new Error("storage unavailable"); });
  const store = createWebRefreshTokenStore("local", browser);
  await store.set("token");
  await expect(store.get()).resolves.toBe("token");
  await store.clear();
  await expect(store.get()).resolves.toBeNull();
  expect(browser).toHaveBeenCalledTimes(1);
});
