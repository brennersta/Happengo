export const maxCoverBytes = 5 * 1024 * 1024;

export function coverResize(width: number, height: number) {
  if (Math.max(width, height) <= 1600) return null;
  return width >= height ? { width: 1600 } : { height: 1600 };
}

export function validCoverSize(bytes: number) {
  return Number.isInteger(bytes) && bytes > 0 && bytes <= maxCoverBytes;
}

export function photoGridColumns(width: number) {
  return width >= 480 ? 5 : 3;
}
