const localOrigin = "https://happengo.app";
const returnToKey = "happengo.auth-return-to";

export function validReturnTo(path: unknown): path is string {
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")
      || /[\\\u0000-\u0020]/.test(path)) return false;
  try {
    const route = decodeURIComponent(new URL(path, localOrigin).pathname);
    return !route.startsWith("//") && !route.includes("\\");
  } catch {
    return false;
  }
}

export function rememberReturnTo(storage: Storage, path: string) {
  if (validReturnTo(path)) storage.setItem(returnToKey, path);
}

export function takeReturnTo(storage: Storage): string | undefined {
  const path = storage.getItem(returnToKey);
  storage.removeItem(returnToKey);
  return validReturnTo(path) ? path : undefined;
}
