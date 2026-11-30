import { readFileSync } from "node:fs";
import path from "node:path";
import { clearTourSeen, localStorageTourStore, readTourSeen, tourSeenKey, tourSeenValue, writeTourSeen, type TourKeyValueStore } from "./tourPersistence";

function memoryStore(seed?: string | null): TourKeyValueStore & { values: Map<string, string> } {
  const values = new Map<string, string>();
  if (seed) values.set(tourSeenKey, seed);
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

test("the tour is unseen until it is saved on this device", async () => {
  const store = memoryStore();
  expect(await readTourSeen(store)).toBe(false);
  await writeTourSeen(store);
  expect(store.values.get(tourSeenKey)).toBe(tourSeenValue);
  expect(await readTourSeen(store)).toBe(true);
  await clearTourSeen(store);
  expect(await readTourSeen(store)).toBe(false);
});

test("a missing or unexpected stored value shows the tour again", async () => {
  expect(await readTourSeen(memoryStore(null))).toBe(false);
  expect(await readTourSeen(memoryStore("later"))).toBe(false);
  expect(await readTourSeen(memoryStore(""))).toBe(false);
});

test("a broken store does not block the first tour", async () => {
  const broken: TourKeyValueStore = {
    getItem: () => {
      throw new Error("storage");
    },
    setItem: () => undefined,
    removeItem: () => undefined,
  };
  expect(await readTourSeen(broken)).toBe(false);
});

test("native persistence goes through AsyncStorage and web uses localStorage", () => {
  const source = readFileSync(path.join(__dirname, "tourStore.ts"), "utf8");
  expect(source).toMatch(/AsyncStorage/);
  expect(source).toMatch(/localStorage/);
  expect(source).toMatch(/Platform\.OS === "web"/);
});

test("the web store reads and writes localStorage", async () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
  const store = localStorageTourStore(storage);
  expect(await readTourSeen(store)).toBe(false);
  await writeTourSeen(store);
  expect(values.get(tourSeenKey)).toBe(tourSeenValue);
  expect(await readTourSeen(store)).toBe(true);
  await clearTourSeen(store);
  expect(values.has(tourSeenKey)).toBe(false);
  expect(await readTourSeen(localStorageTourStore(null))).toBe(false);
});
