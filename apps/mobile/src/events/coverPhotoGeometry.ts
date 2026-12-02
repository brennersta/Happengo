export const maxCoverBytes = 5 * 1024 * 1024;

export function coverResize(width: number, height: number, maxEdge = 1600) {
  if (Math.max(width, height) <= maxEdge) return null;
  return width >= height ? { width: maxEdge } : { height: maxEdge };
}

export function validCoverSize(bytes: number) {
  return Number.isInteger(bytes) && bytes > 0 && bytes <= maxCoverBytes;
}

export function photoGridColumns(width: number) {
  return width >= 480 ? 5 : 3;
}
