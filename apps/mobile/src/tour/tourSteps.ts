export const tourStepIds = [
  "welcome",
  "gesture",
  "pins",
  "preview",
  "details",
  "search",
  "filters",
  "apply",
  "results",
  "list",
  "create",
  "when",
  "friends",
  "tabs",
] as const;

export type TourStepId = (typeof tourStepIds)[number];

export const tourTargets = {
  welcome: "map",
  gesture: "map",
  pins: "pin",
  preview: "preview",
  details: "details",
  search: "search",
  filters: "filters",
  apply: "apply",
  results: "results",
  list: "listItem",
  create: "create",
  when: "when",
  friends: "friends",
  tabs: "tabs",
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
