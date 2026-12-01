import type { DiscoverFilters } from "@/events/discoverFilters";
import type { MapEvent } from "@/events/mapEvents";
import type { LngLat } from "@/map/types";
import type { TourStepId } from "./tourSteps";

export const tourFilters: DiscoverFilters = { tags: ["Music"], when: "next7days", happeningNow: false };

export function exampleEvent(center: LngLat, now: number, title: string, address: string): MapEvent {
  return {
    ...center,
    id: "tour-example",
    title,
    address,
    description: null,
    timeZoneId: "UTC",
    startAt: new Date(now + 3_600_000).toISOString(),
    endAt: new Date(now + 7_200_000).toISOString(),
    tags: ["Music"],
    visibility: "public",
    approvalMode: "open",
    happeningNow: false,
    attendingCount: 0,
    isOwner: false,
    invitedFriendTags: null,
    cancelledAt: null,
    friendsGoing: null,
    coverPhotoUrl: null,
  };
}

export function nearestEvent(events: MapEvent[], center: LngLat): MapEvent | undefined {
  const longitudeScale = Math.cos(center.latitude * Math.PI / 180);
  const distance = (event: MapEvent) =>
    ((event.longitude - center.longitude) * longitudeScale) ** 2 + (event.latitude - center.latitude) ** 2;
  return events.reduce<MapEvent | undefined>(
    (best, event) => !best || distance(event) < distance(best) ? event : best,
    undefined,
  );
}

export function tourEventSet(events: MapEvent[], example: MapEvent) {
  const nearest = nearestEvent(events, example);
  return nearest
    ? { nearest, events: [...events], isExample: false }
    : { nearest: example, events: [example], isExample: true };
}

export function tourPresentation(step: TourStepId | null) {
  if (!step) return null;
  return {
    filterOpen: step === "apply",
    filterApplied: step === "results",
    listOpen: step === "list",
    previewOpen: step === "preview",
    detailsOpen: step === "details",
    createOpen: step === "when" || step === "friends",
    focusPin: step === "pins" || step === "preview",
  };
}
