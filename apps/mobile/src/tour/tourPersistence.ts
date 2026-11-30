export const tourSeenKey = "happengo.discover-tour";
export const tourSeenValue = "seen";

export type TourKeyValueStore = {
  getItem(key: string): Promise<string | null> | string | null;
  setItem(key: string, value: string): Promise<void> | void;
  removeItem(key: string): Promise<void> | void;
};

/** True only after this device has finished or skipped the tour. */
export async function readTourSeen(store: TourKeyValueStore): Promise<boolean> {
  try {
    return (await store.getItem(tourSeenKey)) === tourSeenValue;
  } catch {
    return false;
  }
}

export async function writeTourSeen(store: TourKeyValueStore): Promise<void> {
  await store.setItem(tourSeenKey, tourSeenValue);
}

export async function clearTourSeen(store: TourKeyValueStore): Promise<void> {
  await store.removeItem(tourSeenKey);
}

/** Web keeps the flag in localStorage. Tests pass a storage double. */
export function localStorageTourStore(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null | undefined,
): TourKeyValueStore {
  return {
    getItem: (key) => storage?.getItem(key) ?? null,
    setItem: (key, value) => {
      storage?.setItem(key, value);
    },
    removeItem: (key) => {
      storage?.removeItem(key);
    },
  };
}
