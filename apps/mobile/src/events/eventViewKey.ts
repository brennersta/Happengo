import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { Platform } from "react-native";

export const anonymousViewerKey = "happengo.anonymousViewerKey";
type KeyStore = {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
};
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function createViewerKeyReader(store: () => KeyStore | undefined, generate: () => string) {
  let pending: Promise<string> | undefined;
  return () => (pending ??= (async () => {
    let storage: KeyStore | undefined;
    try {
      storage = store();
      const existing = await storage?.getItem(anonymousViewerKey);
      if (existing && uuid.test(existing)) return existing.toLowerCase();
    } catch {
      // Keep using the session key when persistence is unavailable.
    }
    const key = generate();
    try { await storage?.setItem(anonymousViewerKey, key); } catch { /* use the key in memory */ }
    return key;
  })().catch((error: unknown) => {
    pending = undefined;
    throw error;
  }));
}

export function viewerKeyStore(platform: string, web: () => KeyStore | undefined, native: KeyStore) {
  return platform === "web" ? web() : native;
}

export const readAnonymousViewerKey = createViewerKeyReader(
  () => viewerKeyStore(Platform.OS, () => typeof window === "undefined" ? undefined : window.localStorage, AsyncStorage),
  randomUUID,
);
