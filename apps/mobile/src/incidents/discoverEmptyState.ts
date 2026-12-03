import type { DiscoverKind } from "./discoverItems";

type Status = "pending" | "error" | "success";
export function discoverEmptyState({ tour, kind, filtered, count, events, incidents }: {
  tour: boolean; kind: DiscoverKind; filtered: boolean; count: number; events: Status; incidents: Status;
}) {
  if (tour) return "none";
  const queries = kind === "events" ? [events] : kind === "incidents" ? [incidents] : [events, incidents];
  if (queries.includes("error")) return "error";
  if (queries.includes("pending")) return "loading";
  if (count > 0) return "none";
  if (kind === "incidents") return "incidentsEmpty";
  return filtered ? "noMatches" : "invite";
}
