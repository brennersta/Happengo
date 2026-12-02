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
    timeZoneId: "Europe/Tallinn",
    startAt: new Date(now + 3_600_000).toISOString(),
    endAt: new Date(now + 7_200_000).toISOString(),
    tags: ["Music"],
    visibility: "public",
    approvalMode: "open",
    happeningNow: false,
    attendingCount: 0,
    interestedCount: 0,
    isInterested: false,
    moderationState: "none",
    photosEnabled: true,
    commentsEnabled: true,
    photos: [],
    photoCount: 0,
    hostUserId: null,
    hostDisplayName: null,
    canUploadPhotos: false,
    photoUploadsClosesAt: null,
    myAttendanceStatus: null,
    isOwner: false,
    invitedFriendTags: null,
    cancelledAt: null,
    friendsGoing: null,
    coverPhotoUrl: null,
  };
}

export function tourEventSet(example: MapEvent) {
  return { nearest: example, events: [example], isExample: true };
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
  };
}
