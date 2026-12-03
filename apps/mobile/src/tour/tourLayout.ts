export const guidedFilterFooterHeight = 112;

export type Box = { x: number; y: number; width: number; height: number };
export type SafeInsets = { top: number; right: number; bottom: number; left: number };

export function holeFor(target: Box, pad: number, screen: { width: number; height: number }): Box {
  const x = clamp(target.x - pad, 8, screen.width - 8);
  const y = clamp(target.y - pad, 8, screen.height - 8);
  const right = clamp(target.x + target.width + pad, 8, screen.width - 8);
  const bottom = clamp(target.y + target.height + pad, 8, screen.height - 8);
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) };
}

/**
 * Prefer the bubble just below the spotlight. When that would leave the safe
 * area, sit it above the spotlight. The result always stays inside the screen.
 */
export function placeBubble({
  hole,
  screen,
  bubble,
  safe,
  gap = 12,
}: {
  hole: Box;
  screen: { width: number; height: number };
  bubble: { width: number; height: number };
  safe: SafeInsets;
  gap?: number;
}): { x: number; y: number } {
  const minX = safe.left;
  const maxX = screen.width - safe.right - bubble.width;
  const minY = safe.top;
  const maxY = screen.height - safe.bottom - bubble.height;
  const x = clamp(hole.x + hole.width / 2 - bubble.width / 2, Math.min(minX, maxX), Math.max(minX, maxX));
  const below = hole.y + hole.height + gap;
  const above = hole.y - gap - bubble.height;
  const fitsBelow = below <= maxY;
  const fitsAbove = above >= minY;
  const y = fitsBelow ? below : fitsAbove ? above : clamp(below, Math.min(minY, maxY), Math.max(minY, maxY));
  return { x, y };
}

/**
 * The welcome and closing steps spotlight the map itself. Keep the frame
 * clear of the top search row, the right-hand buttons, and the tab bar.
 */
export function frameMapHole(target: Box, screen: { width: number; height: number }): Box {
  const wide = screen.width >= 768;
  const topInset = wide ? 200 : 104;
  const bottomInset = wide ? 90 : 96;
  const x = clamp(target.x + 8, 8, screen.width - 8);
  const y = clamp(Math.max(target.y + 8, topInset), 8, screen.height - 8);
  const right = clamp(target.x + target.width - 8, 8, screen.width - 8);
  const bottom = clamp(target.y + target.height - bottomInset, 8, screen.height - 8);
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) };
}

export function spotlightPad(target: string): number {
  if (target === "map") return 0;
  if (target === "pin") return 12;
  return 6;
}

export function spotlightRadius(hole: Box): number {
  return Math.min(18, hole.width / 2, hole.height / 2);
}

export function roundedCutout(hole: Box, width: number, height: number, extraHole?: Box | null): string {
  return `M0 0H${width}V${height}H0Z ${roundedBoxPath(hole)}${extraHole ? ` ${roundedBoxPath(extraHole)}` : ""}`;
}

function roundedBoxPath(hole: Box): string {
  const { x, y } = hole;
  const right = x + hole.width;
  const bottom = y + hole.height;
  const r = spotlightRadius(hole);
  return `M${x + r} ${y}H${right - r}Q${right} ${y} ${right} ${y + r}V${bottom - r}Q${right} ${bottom} ${right - r} ${bottom}H${x + r}Q${x} ${bottom} ${x} ${bottom - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;
}

/** Pick the pin closest to the middle of the map. Clusters are a fallback. */
export function choosePinBox(
  markers: { box: Box; cluster: boolean }[],
  map: Box | null,
): Box | null {
  const pins = markers.filter((marker) => !marker.cluster);
  const pool = pins.length > 0 ? pins : markers;
  if (pool.length === 0) return null;
  const cx = map ? map.x + map.width / 2 : pool[0]!.box.x;
  const cy = map ? map.y + map.height / 2 : pool[0]!.box.y;
  let best = pool[0]!.box;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const marker of pool) {
    const dx = marker.box.x + marker.box.width / 2 - cx;
    const dy = marker.box.y + marker.box.height / 2 - cy;
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) {
      best = marker.box;
      bestDistance = distance;
    }
  }
  return best;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function placeBubbleBeside({
  hole,
  avoid,
  screen,
  bubble,
  safe,
  gap = 16,
}: {
  hole: Box;
  avoid: Box;
  screen: Pick<Box, "width" | "height">;
  bubble: Pick<Box, "width" | "height">;
  safe: SafeInsets;
  gap?: number;
}): Box | null {
  const available = Math.min(avoid.x - gap, screen.width - safe.right) - safe.left;
  if (available < 220) return null;
  const width = Math.min(360, available, Math.max(220, bubble.width));
  const x = clamp(avoid.x - gap - width, safe.left, screen.width - safe.right - width);
  const y = clamp(hole.y + hole.height - bubble.height, safe.top, Math.max(safe.top, screen.height - safe.bottom - bubble.height));
  return { x, y, width, height: bubble.height };
}
