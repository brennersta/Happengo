export function validReturnTo(path: unknown): path is string {
  return typeof path === "string" && path.startsWith("/") && !path.startsWith("//")
    && !/[\\\u0000-\u0020]/.test(path);
}
