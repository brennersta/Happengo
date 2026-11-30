/** iOS Safari zooms the page when this is missing or when an input is under 16px. */
export const webViewportContent = "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover";

/** Overlay controls refuse double-tap zoom. The map canvas keeps its own gestures. */
export const webChromeCss = `
  input, textarea, select { font-size: 16px !important; }
  body, body * { touch-action: manipulation; }
  .maplibregl-canvas-container, .maplibregl-canvas { touch-action: none !important; }
  :focus:not(:focus-visible) { outline: none !important; }
  [data-map-popup] [tabindex="-1"] { outline: none !important; }
`;

export function isMapZoomTarget(target: EventTarget | null): boolean {
  if (target == null || typeof target !== "object" || !("closest" in target)) return false;
  const closest = (target as { closest: (selector: string) => unknown }).closest;
  return closest.call(target, ".maplibregl-canvas-container, .maplibregl-canvas") != null;
}
