import { usePathname } from "expo-router";

/** Inactive tab scenes stay mounted and transparent, so they must not paint. */
export function useScreenActive(matches: (path: string) => boolean): boolean {
  const path = usePathname().replace(/\/$/, "") || "/";
  return matches(path);
}
