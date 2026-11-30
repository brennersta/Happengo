export const tourStepIds = [
  "welcome",
  "gesture",
  "pins",
  "search",
  "filters",
  "list",
  "create",
  "tabs",
  "done",
] as const;

export type TourStepId = (typeof tourStepIds)[number];

export const tourTargets = {
  welcome: "map",
  gesture: "map",
  pins: "pin",
  search: "search",
  filters: "filters",
  list: "list",
  create: "create",
  tabs: "tabs",
  done: "map",
} as const;

export type TourAnchorId = Exclude<(typeof tourTargets)[TourStepId], "pin"> | "map";
export type TourTarget = (typeof tourTargets)[TourStepId];

export function tourStepCount(): number {
  return tourStepIds.length;
}

export function clampTourStep(index: number): number {
  if (!Number.isFinite(index)) return 0;
  return Math.min(tourStepIds.length - 1, Math.max(0, Math.trunc(index)));
}

export function tourStep(index: number): { id: TourStepId; target: TourTarget; index: number } {
  const clamped = clampTourStep(index);
  const id = tourStepIds[clamped] ?? "welcome";
  return { id, target: tourTargets[id], index: clamped };
}

export function isDiscoverPath(path: string): boolean {
  const normalized = path.replace(/\/$/, "") || "/";
  return normalized === "/" || normalized === "/index";
}
