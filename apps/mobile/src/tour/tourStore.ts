import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { localStorageTourStore, type TourKeyValueStore } from "./tourPersistence";

export function tourStore(): TourKeyValueStore {
  if (Platform.OS === "web") return localStorageTourStore(globalThis.localStorage);
  return AsyncStorage;
}
