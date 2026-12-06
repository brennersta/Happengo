import { demoHostProfile, getDemoProfile } from "./profile";
import { demoRole, demoPhotoNow, demoSuspended } from "./demoRole";
import type { components } from "@happengo/api-client";
import { hasEnded, isHappeningNow } from "../events/liveState";
import { discoverDateWindow, isCalendarDate, type WhenFilter } from "../events/discoverFilters";

export { hasEnded, isHappeningNow };

export type EventMapResponse = components["schemas"]["EventMapResponse"];
export type EventResponse = components["schemas"]["EventResponse"];
export type CreateEventRequest = components["schemas"]["CreateEventRequest"];
export type AttendanceStatus = components["schemas"]["AttendanceStatus"];
export type AttendanceResponse = components["schemas"]["AttendanceResponse"];
export type MyAttendanceResponse = components["schemas"]["MyAttendanceResponse"];
export type PendingAttendanceRequest = components["schemas"]["PendingAttendanceRequest"];
export type PendingAttendanceResponse = components["schemas"]["PendingAttendanceResponse"];

export const mapResultLimit = 500;

const tallinn = { longitude: 24.7536, latitude: 59.437 };

export const liveEventId = "00000000-0000-4000-8000-000000000001";
export const unlistedEventId = "00000000-0000-4000-8000-000000000002";
export const endedStrangerEventId = "00000000-0000-4000-8000-000000000003";
export const lunchEventId = "00000000-0000-4000-8000-000000000004";
export const runEventId = "00000000-0000-4000-8000-000000000005";
export const studioEventId = "00000000-0000-4000-8000-000000000006";
export const picnicEventId = "00000000-0000-4000-8000-000000000007";
export const requestEventId = "00000000-0000-4000-8000-000000000008";
export const quayEventId = "00000000-0000-4000-8000-000000000009";

function createFixtures(now: Date): EventResponse[] {
  const nowMs = now.getTime();
  const base = {
    description: null,
    timeZoneId: "Europe/Tallinn",
    address: "Tallinn, Estonia",
    visibility: "public" as const,
    approvalMode: "open" as const,
    happeningNow: false,
    isOwner: false,
    attendingCount: 0,
    interestedCount: 0,
    isInterested: false,
    moderationState: "none" as const,
    photosEnabled: true,
    commentsEnabled: true,
    hostUserId: null,
    hostDisplayName: null,
    photos: [],
    photoCount: 0,
    canUploadPhotos: false,
    photoUploadsClosesAt: null,
    myAttendanceStatus: null,
    friendsGoing: null,
    coverPhotoUrl: null,
    invitedFriendTags: null,
    cancelledAt: null,
    longitude: tallinn.longitude,
    latitude: tallinn.latitude,
  };
  return [
    {
      ...base,
      id: liveEventId,
      title: "Harbour choir",
      friendsGoing: { count: 3, names: ["Ana", "Bruno", "Camila"] },
      startAt: new Date(nowMs - 30 * 60_000).toISOString(),
      endAt: new Date(nowMs + 90 * 60_000).toISOString(),
      tags: ["Music"],
      happeningNow: true,
      description: "A short harbour rehearsal, open to anyone nearby.",
    },
    {
      ...base,
      id: unlistedEventId,
      title: "Unlisted gathering",
      startAt: new Date(nowMs - 30 * 60_000).toISOString(),
      endAt: new Date(nowMs + 90 * 60_000).toISOString(),
      tags: ["Family"],
      visibility: "unlisted",
    },
    {
      ...base,
      id: endedStrangerEventId,
      title: "Ended gathering",
      startAt: new Date(nowMs - 4 * 60 * 60_000).toISOString(),
      endAt: new Date(nowMs - 2 * 60 * 60_000).toISOString(),
      tags: ["Culture"],
    },
    {
      ...base,
      id: lunchEventId,
      title: "Market lunch",
      friendsGoing: { count: 1, names: ["Ana"] },
      startAt: new Date(nowMs + 2 * 60 * 60_000).toISOString(),
      endAt: new Date(nowMs + 5 * 60 * 60_000).toISOString(),
      tags: ["Food"],
      longitude: 24.77,
      latitude: 59.445,
    },
    {
      ...base,
      id: runEventId,
      title: "Kadriorg run",
      startAt: new Date(nowMs + 3 * 60 * 60_000).toISOString(),
      endAt: new Date(nowMs + 4 * 60 * 60_000).toISOString(),
      tags: ["Sports", "Outdoor"],
      longitude: 24.735,
      latitude: 59.43,
    },
    {
      ...base,
      id: studioEventId,
      title: "Studio night",
      startAt: new Date(nowMs + 6 * 60 * 60_000).toISOString(),
      endAt: new Date(nowMs + 9 * 60 * 60_000).toISOString(),
      tags: ["Art"],
      description: "An evening in the studio. The host approves each request.",
      approvalMode: "approval",
      isOwner: true,
      attendingCount: 1,
      longitude: 24.76,
      latitude: 59.428,
    },
    {
      ...base,
      id: requestEventId,
      title: "Gallery opening",
      startAt: new Date(nowMs + 8 * 60 * 60_000).toISOString(),
      endAt: new Date(nowMs + 10 * 60 * 60_000).toISOString(),
      tags: ["Nightlife"],
      approvalMode: "approval",
      longitude: 24.742,
      latitude: 59.44,
    },
    {
      ...base,
      id: quayEventId,
      title: "Quay meetup",
      startAt: new Date(nowMs + 60 * 60_000).toISOString(),
      endAt: new Date(nowMs + 3 * 60 * 60_000).toISOString(),
      tags: ["Culture"],
      description: "Meets at the same quay as the harbour choir.",
    },
    {
      ...base,
      id: picnicEventId,
      title: "Sunday picnic",
      startAt: new Date(nowMs - 26 * 60 * 60_000).toISOString(),
      endAt: new Date(nowMs - 24 * 60 * 60_000).toISOString(),
      tags: ["Family"],
      description: "A family picnic that has already ended.",
      isOwner: true,
      attendingCount: 1,
      longitude: 24.748,
      latitude: 59.45,
    },
  ];
}

const fixtures = createFixtures(new Date());
const recapId = "demo-past-attended";
const demoPhotoFixtures: EventResponse["photos"] = Array.from({ length: 10 }, (_, index) => ({
  id: `fixture-photo-${index + 1}`, url: "/icon-512.png", thumbUrl: "/icon-512.png",
  width: 512, height: 512, moderationState: "none", uploadedByUserId: "demo-host",
  uploadedByDisplayName: "Demo Host", canDelete: false, uploadedAt: new Date().toISOString(),
}));
const recapStart = new Date(Date.now() - 3 * 3_600_000).toISOString();
const recapEnd = new Date(Date.now() - 2 * 3_600_000).toISOString();
const recapSeed = fixtures[0];
if (recapSeed) {
  fixtures.push({ ...recapSeed, id: recapId, title: "Harbour photo recap", isOwner: false, startAt: recapStart,
    endAt: recapEnd, photos: demoPhotoFixtures.slice(0, 3) });
  fixtures.push({ ...recapSeed, id: "demo-past-hosted", title: "Hosted photo recap", isOwner: true, startAt: recapStart,
    endAt: recapEnd, photos: [] });
  recapSeed.photos = demoPhotoFixtures;
}
const demoEvents: EventResponse[] = [];
const attendance = new Map<string, AttendanceStatus>();
const pendingUsers = new Map<string, PendingAttendanceRequest[]>();
const shareTokens = new Map<string, string>();
const demoUserId = "demo-current-user";
/** Synthetic requester so the single-user demo can exercise owner approve and decline. */
export const demoPendingRequesterId = "00000000-0000-4000-8000-0000000000aa";
let nextDemoId = 101;

function seedFixtureRelations(): void {
  attendance.set(attendanceKey(studioEventId), "attending");
  attendance.set(attendanceKey(studioEventId, demoPendingRequesterId), "requested");
  pendingUsers.set(studioEventId, [{
    userId: demoPendingRequesterId,
    displayName: "Demo Guest",
    requestedAt: new Date(Date.now() - 12 * 60_000).toISOString(),
  }]);
  attendance.set(attendanceKey(picnicEventId), "attending");
  attendance.set(attendanceKey(recapId), "attending");
  shareTokens.set(unlistedEventId, "demo-unlisted-token");
}

function attendanceKey(eventId: string, userId = demoUserId): string {
  return `${eventId}:${userId}`;
}

/** Creates an in-memory event for the development-only mock API. */
export function createDemoEvent(request: CreateEventRequest, now = new Date()): EventResponse | null {
  if (
    !request.title || !request.startAt || !request.endAt || !request.timeZoneId || !request.address
    || request.longitude == null || request.latitude == null || !request.visibility || !request.approvalMode
    || !request.tags || request.tags.length === 0
  ) return null;

  const id = `00000000-0000-4000-8000-${String(nextDemoId++).padStart(12, "0")}`;
  const event: EventResponse = {
    id,
    title: request.title,
    description: request.description ?? null,
    externalUrl: request.externalUrl?.trim() || null,
    startAt: request.startAt,
    endAt: request.endAt,
    timeZoneId: request.timeZoneId,
    address: request.address,
    tags: request.tags ?? [],
    languages: request.languages ?? [],
    visibility: request.visibility,
    approvalMode: request.approvalMode,
    happeningNow: isHappeningNow(request.startAt, request.endAt, now),
    isOwner: true,
    attendingCount: 1,
    interestedCount: 0,
    isInterested: false,
    moderationState: "none" as const,
    photosEnabled: request.photosEnabled ?? true,
    commentsEnabled: request.commentsEnabled ?? true,
    hostUserId: "demo-user",
    hostDisplayName: "Demo User",
    photos: [],
    photoCount: 0,
    canUploadPhotos: true,
    myAttendanceStatus: "attending",
    photoUploadsClosesAt: new Date(Date.parse(request.endAt) + 24 * 3_600_000).toISOString(),
    friendsGoing: null,
    coverPhotoUrl: null,
    invitedFriendTags: request.visibility === "friends_only" ? [...(request.invitedFriendTags ?? [])] : [],
    cancelledAt: null,
    longitude: request.longitude,
    latitude: request.latitude,
  };
  if (request.visibility === "unlisted") {
    shareTokens.set(id, `demo-share-${String(nextDemoId).padStart(12, "0")}`);
  }
  demoEvents.unshift(event);
  attendance.set(attendanceKey(event.id), "attending");
  if (request.approvalMode === "approval") {
    pendingUsers.set(id, [{
      userId: demoPendingRequesterId,
      displayName: "Demo Guest",
      requestedAt: now.toISOString(),
    }]);
    attendance.set(attendanceKey(id, demoPendingRequesterId), "requested");
  }
  return publish(event, now);
}

const demoReactions = new Map<string, Map<string, string>>();

export function eventDemoReactions(eventId: string, token: string | null, reaction?: unknown) {
  const event = readableDemoEvent(eventId, token);
  if (!event || demoRole() === "signed-out" || !participates(event) || event.cancelledAt || !hasEnded(event.endAt, new Date()))
    return { status: 404 };
  const key = demoRole() || "demo-user";
  const values = demoReactions.get(eventId) ?? new Map<string, string>();
  if (reaction !== undefined) {
    if (reaction !== "lovedIt" && reaction !== "fun" && reaction !== "wouldGoAgain") return { status: 400 };
    values.set(key, reaction);
    demoReactions.set(eventId, values);
  }
  const all = [...values.values()];
  return { status: 200, data: {
    selected: values.get(key) ?? null,
    lovedIt: all.filter((value) => value === "lovedIt").length,
    fun: all.filter((value) => value === "fun").length,
    wouldGoAgain: all.filter((value) => value === "wouldGoAgain").length,
  } };
}

export function resetDemoEvents(): void {
  demoViews.clear();
  demoReactions.clear();
  demoEvents.length = 0;
  attendance.clear();
  pendingUsers.clear();
  shareTokens.clear();
  nextDemoId = 101;
  for (let index = 0; index < fixtures.length; index += 1) {
    const event = fixtures[index];
    if (!event) continue;
    const owned = event.id === studioEventId || event.id === picnicEventId;
    fixtures[index] = { ...event, attendingCount: owned ? 1 : 0, interestedCount: 0, isInterested: false };
  }
  seedFixtureRelations();
}

seedFixtureRelations();

export function getDemoAttendance(eventId: string, token?: string | null): MyAttendanceResponse | null {
  const event = readableDemoEvent(eventId, token);
  if (!event) return null;
  return { eventId, status: attendance.get(attendanceKey(eventId)) ?? null };
}

export function getDemoPendingRequests(eventId: string): PendingAttendanceResponse | null {
  const event = [...demoEvents, ...fixtures].find((item) => item.id === eventId && item.isOwner);
  return event ? { requests: (pendingUsers.get(eventId) ?? []).map((request) => ({ ...request })) } : null;
}

export function revealDemoShareToken(eventId: string) {
  const event = getEvent(eventId);
  const shareToken = shareTokens.get(eventId);
  return event?.isOwner && event.visibility === "unlisted" && shareToken ? { eventId, shareToken } : null;
}

export function getSharedDemoEvent(token: string, now = new Date()): EventResponse | null {
  const event = [...demoEvents, ...fixtures].find((item) => item.visibility === "unlisted"
    && shareTokens.get(item.id) === token);
  return event && !event.cancelledAt && !hasEnded(event.endAt, now) ? publish(event, now) : null;
}

function readableDemoEvent(eventId: string, token?: string | null) {
  const shared = token ? getSharedDemoEvent(token) : null;
  return getEvent(eventId) ?? (shared?.id === eventId ? shared : null);
}

export function setDemoInterest(eventId: string, marked: boolean, token?: string | null) {
  const event = readableDemoEvent(eventId, token);
  if (!event) return 404;
  if (event.isOwner || event.cancelledAt || hasEnded(event.endAt, new Date())
      || attendance.get(attendanceKey(eventId)) === "attending") return 409;
  updateDemoInterest(eventId, marked);
  return 204;
}

function updateDemoInterest(eventId: string, marked: boolean) {
  const events = demoEvents.some((item) => item.id === eventId) ? demoEvents : fixtures;
  const index = events.findIndex((item) => item.id === eventId);
  const event = events[index];
  if (event && event.isInterested !== marked) {
    events[index] = { ...event, isInterested: marked, interestedCount: event.interestedCount + (marked ? 1 : -1) };
  }
}

export function requestDemoAttendance(eventId: string, shareToken: string | null): AttendanceResponse | null {
  const event = readableDemoEvent(eventId, shareToken);
  if (!event || event.isOwner || event.cancelledAt || hasEnded(event.endAt, new Date())) return null;
  if (event.visibility === "unlisted" && shareTokens.get(eventId) !== shareToken) return null;
  if (event.visibility === "friends_only") return null;

  const key = attendanceKey(eventId);
  const current = attendance.get(key);
  if (current === "attending" || current === "requested") {
    return { eventId, status: current, attendingCount: event.attendingCount };
  }
  if (current === "rejected") return null;

  const status: AttendanceStatus = event.approvalMode === "open" ? "attending" : "requested";
  attendance.set(key, status);
  if (status === "attending") updateDemoInterest(eventId, false);
  const attendingCount = event.attendingCount + (status === "attending" ? 1 : 0);
  updateDemoAttendingCount(eventId, attendingCount);
  return { eventId, status, attendingCount };
}

export type EditEventRequest = components["schemas"]["EditEventRequest"];

export function editDemoEvent(eventId: string, request: EditEventRequest, now = new Date()): EventResponse | null {
  const event = [...demoEvents, ...fixtures].find((item) => item.id === eventId && item.isOwner);
  if (
    !event || hasEnded(event.endAt, now) || !request.title || !request.startAt || !request.endAt
    || !request.timeZoneId || !request.address || request.longitude == null || request.latitude == null
    || !request.tags?.length
  ) return null;
  Object.assign(event, {
    photosEnabled: request.photosEnabled ?? event.photosEnabled,
    commentsEnabled: request.commentsEnabled ?? event.commentsEnabled,
    title: request.title,
    description: request.description ?? null,
    externalUrl: request.externalUrl?.trim() || null,
    startAt: request.startAt,
    endAt: request.endAt,
    timeZoneId: request.timeZoneId,
    address: request.address,
    longitude: request.longitude,
    latitude: request.latitude,
    tags: [...request.tags],
    languages: request.languages ?? event.languages,
    invitedFriendTags: event.visibility === "friends_only" ? [...(request.invitedFriendTags ?? [])] : event.invitedFriendTags,
    happeningNow: !event.cancelledAt && isHappeningNow(request.startAt, request.endAt, now),
  });
  return publish(event, now);
}

export function cancelDemoEvent(eventId: string, now = new Date()): EventResponse | null {
  const event = [...demoEvents, ...fixtures].find((item) => item.id === eventId && item.isOwner);
  if (!event) return null;
  event.cancelledAt ??= now.toISOString();
  event.happeningNow = false;
  return publish(event, now);
}

export function decideDemoAttendance(
  eventId: string,
  userId: string,
  decision: "attending" | "rejected",
): AttendanceResponse | null {
  const event = [...demoEvents, ...fixtures].find((item) => item.id === eventId && item.isOwner);
  const requests = pendingUsers.get(eventId) ?? [];
  if (!event || !requests.some((request) => request.userId === userId)) return null;
  pendingUsers.set(eventId, requests.filter((request) => request.userId !== userId));
  attendance.set(attendanceKey(eventId, userId), decision);
  const attendingCount = event.attendingCount + (decision === "attending" ? 1 : 0);
  updateDemoAttendingCount(eventId, attendingCount);
  return { eventId, status: decision, attendingCount };
}

export function cancelDemoAttendance(eventId: string): AttendanceResponse | null {
  const event = getEvent(eventId);
  if (!event || event.isOwner || attendance.get(attendanceKey(eventId)) !== "attending") return null;
  attendance.set(attendanceKey(eventId), "cancelled");
  const attendingCount = Math.max(0, event.attendingCount - 1);
  updateDemoAttendingCount(eventId, attendingCount);
  return { eventId, status: "cancelled", attendingCount };
}

function updateDemoAttendingCount(eventId: string, attendingCount: number): void {
  const eventIndex = demoEvents.findIndex((item) => item.id === eventId);
  if (eventIndex >= 0) {
    const event = demoEvents[eventIndex];
    if (event) demoEvents[eventIndex] = { ...event, attendingCount };
    return;
  }
  const fixtureIndex = fixtures.findIndex((item) => item.id === eventId);
  if (fixtureIndex >= 0) {
    const event = fixtures[fixtureIndex];
    if (event) fixtures[fixtureIndex] = { ...event, attendingCount };
  }
}

function storedEvent(id: string) {
  return [...demoEvents, ...fixtures].find((item) => item.id === id);
}

function viewerOwns(event: EventResponse) {
  const role = demoRole();
  return role === "host" ? true : role && role !== "moderator" ? false : event.isOwner;
}

function participates(event: EventResponse) {
  const role = demoRole();
  return viewerOwns(event) || role === "attending" || ((!role || role === "moderator") && attendance.get(attendanceKey(event.id)) === "attending");
}

export function changeDemoSettings(id: string, value: { photosEnabled: boolean; commentsEnabled: boolean }) {
  const event = storedEvent(id);
  if (!event || !viewerOwns(event) || event.cancelledAt) return null;
  Object.assign(event, value);
  return publish(event, new Date());
}

export function addDemoPhoto(id: string, file: Blob | null, shareToken?: string, asCover = false) {
  const event = storedEvent(id);
  const now = new Date();
  const fail = (status: number, code: string) => ({ status, code, data: null } as const);
  if (demoRole() === "signed-out") return fail(401, "unauthorized");
  if (!event || !(getEvent(id) || (shareToken && getSharedDemoEvent(shareToken)?.id === id))) return fail(404, "not_found");
  if (!participates(event) || (asCover && !viewerOwns(event))) return fail(403, "not_participant");
  if (demoSuspended()) return fail(403, "account_suspended");
  if (!event.photosEnabled) return fail(409, "photos_disabled");
  if (event.cancelledAt) return fail(409, "event_cancelled");
  if (demoPhotoNow(now).getTime() > Date.parse(event.endAt) + 24 * 3_600_000) return fail(409, "upload_window_closed");
  if (event.photos.length >= 10) return fail(409, "photo_limit");
  if (!file || file.size === 0 || file.size > 5 * 1024 * 1024) return fail(400, "invalid_photo");
  const url = URL.createObjectURL(file);
  event.photos = [...event.photos, {
    id: `demo-photo-${nextDemoId++}`, url, thumbUrl: url, width: null, height: null,
    moderationState: "none", uploadedByUserId: demoRole() === "attending" ? "demo-attendee" : "demo-user",
    uploadedByDisplayName: demoRole() === "attending" ? "Demo Attendee" : "Demo User",
    uploadedAt: now.toISOString(), canDelete: true,
  }];
  if (asCover) event.coverPhotoUrl = url;
  return { status: 201, code: null, data: publish(event, now) };
}

export function setDemoCover(id: string, photoId: string) {
  const event = storedEvent(id);
  const photo = event?.photos.find((item) => item.id === photoId && item.uploadedByUserId === (event.hostUserId ?? "demo-user")
    && item.moderationState === "none");
  if (!event || !photo || !viewerOwns(event) || !event.photosEnabled || event.cancelledAt || demoSuspended()) return null;
  event.coverPhotoUrl = photo.thumbUrl;
  return publish(event, new Date());
}

export function removeDemoPhoto(id: string, photoId: string) {
  const event = storedEvent(id);
  const photo = event?.photos.find((item) => item.id === photoId);
  const user = demoRole() === "attending" ? "demo-attendee" : demoRole() && demoRole() !== "host" && demoRole() !== "moderator" ? "" : "demo-user";
  if (!event || !photo || (!viewerOwns(event) && photo.uploadedByUserId !== user)) return null;
  event.photos = event.photos.filter((item) => item.id !== photoId);
  if (photo.url.startsWith("blob:")) URL.revokeObjectURL(photo.url);
  return publish(event, new Date());
}

export function getEvent(id: string, now = new Date()): EventResponse | null {
  const event = [...demoEvents, ...fixtures].find((item) => item.id === id);
  if (!event || (event.visibility !== "public" && !viewerOwns(event))) return null;
  const attending = attendance.get(attendanceKey(event.id)) === "attending";
  if (hasEnded(event.endAt, now) && !viewerOwns(event) && !attending && !participates(event)) return null;
  return publish(event, now);
}

const demoViews = new Map<string, { eventId: string; kind: "preview" | "page"; viewer: string; createdAt: number }>();
const localViewDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Tallinn", year: "numeric", month: "2-digit", day: "2-digit" });

export function recordDemoView(eventId: string, value: unknown, now = new Date()): number {
  if (!value || typeof value !== "object" || !("kind" in value) || (value.kind !== "preview" && value.kind !== "page")) return 400;
  const { kind } = value;
  const shareToken = "shareToken" in value && typeof value.shareToken === "string" ? value.shareToken : undefined;
  const profile = getDemoProfile();
  const event = readableDemoEvent(eventId, shareToken);
  if (!event) return 404;
  const anonymous = demoRole() === "signed-out";
  const key = "viewerKey" in value && typeof value.viewerKey === "string" ? value.viewerKey : "";
  if (anonymous && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)) return 400;
  if (!anonymous && event.isOwner) return 204;
  const viewer = anonymous ? `a:${key.toLowerCase()}` : `u:${profile.id}`;
  const receipt = `${eventId}:${kind}:${viewer}:${localViewDate.format(now)}`;
  if (!demoViews.has(receipt)) demoViews.set(receipt, { eventId, kind, viewer, createdAt: now.getTime() });
  return 204;
}

function publish(event: EventResponse, now: Date, firstOnly = false): EventResponse {
  const { shareToken: _shareToken, invitedFriendTags, ...rest } = event;
  const isOwner = viewerOwns(event);
  const eventViews = demoRole() !== "signed-out" && (isOwner || getDemoProfile().isModerator)
    ? [...demoViews.values()].filter((row) => row.eventId === event.id) : undefined;
  const user = demoRole() === "attending" ? "demo-attendee" : demoRole() && demoRole() !== "host" && demoRole() !== "moderator" ? "" : "demo-user";
  const photos = event.photosEnabled || isOwner ? event.photos
    .filter((photo) => isOwner || photo.uploadedByUserId === user || photo.moderationState === "none")
    .map((photo) => ({ ...photo, canDelete: isOwner || photo.uploadedByUserId === user })) : [];
  const hostId = event.hostUserId ?? (event.isOwner ? "demo-user" : "demo-host");
  const cover = photos.find((photo) => photo.uploadedByUserId === hostId && photo.thumbUrl === event.coverPhotoUrl)
    ?? photos.find((photo) => photo.uploadedByUserId === hostId);
  const arrangedPhotos = cover ? [cover, ...photos.filter((photo) => photo.id !== cover.id)] : photos;
  const closesAt = event.cancelledAt ? null : new Date(Date.parse(event.endAt) + 24 * 3_600_000).toISOString();
  return {
    ...rest,
    ...(eventViews ? {
      previewOpenCount: eventViews.filter((row) => row.kind === "preview").length,
      pageViewCount: eventViews.filter((row) => row.kind === "page").length,
    } : {}),
    isOwner,
    hostUserId: event.hostUserId ?? (event.isOwner ? "demo-user" : "demo-host"),
    hostDisplayName: event.hostDisplayName ?? (event.isOwner ? getDemoProfile().displayName : demoHostProfile.displayName),
    hostVerification: event.isOwner ? getDemoProfile().verification : demoHostProfile.verification,
    hostAvatarUrl: firstOnly ? null : event.isOwner ? getDemoProfile().avatarUrl : demoHostProfile.avatarUrl,
    happeningNow: isHappeningNow(event.startAt, event.endAt, now),
    invitedFriendTags: isOwner ? invitedFriendTags ?? [] : null,
    photos: firstOnly ? (cover ? [cover] : []) : arrangedPhotos,
    photoCount: photos.length,
    coverPhotoUrl: cover?.thumbUrl ?? null,
    canUploadPhotos: participates(event) && event.photosEnabled && closesAt !== null
      && demoPhotoNow(now).getTime() <= Date.parse(closesAt) && event.photos.length < 10 && !demoSuspended(),
    photoUploadsClosesAt: closesAt,
    myAttendanceStatus: attendance.get(attendanceKey(event.id)) ?? null,
  };
}

/**
 * Viewport events for the map. Unlisted events are never returned, including
 * for the owner. A share token is not an input and does not grant access.
 * Events leave the map at endAt (now >= endAt).
 */
export type DemoListFilters = {
  tags?: readonly string[];
  languages?: readonly string[];
  happeningNow?: boolean;
  when?: WhenFilter;
  timeZoneId?: string;
  sort?: "time" | "popular";
};

export function isValidListDateFilter(when: string, timeZoneId: string): boolean {
  if (!["now", "today", "weekend", "next7days"].includes(when) && !isCalendarDate(when)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: timeZoneId });
    return true;
  } catch {
    return false;
  }
}

export function listEvents(bbox: string | null, now = new Date(), filters: DemoListFilters = {}): EventMapResponse {
  const box = parseBbox(bbox);
  if (!box) return { items: [], limit: mapResultLimit, truncated: false };
  const window = discoverDateWindow(now, filters.when ?? "now", filters.timeZoneId ?? "Europe/Tallinn");
  const [minLng, minLat, maxLng, maxLat] = box;
  const items = [...fixtures, ...demoEvents]
    .filter((event) => event.visibility !== "unlisted")
    .filter((event) => event.visibility !== "friends_only" || event.isOwner)
    .filter((event) => !event.cancelledAt)
    .filter((event) => !hasEnded(event.endAt, now))
    .filter((event) => !window || (Date.parse(event.startAt) < window.end && Date.parse(event.endAt) > window.start))
    .filter((event) => !filters.languages?.length || event.languages?.some((language) => filters.languages?.includes(language)))
    .filter((event) => !filters.tags?.length || event.tags.some((tag) => filters.tags?.includes(tag)))
    .filter((event) => !filters.happeningNow || isHappeningNow(event.startAt, event.endAt, now))
    .filter(
      (event) =>
        event.longitude >= minLng &&
        event.longitude <= maxLng &&
        event.latitude >= minLat &&
        event.latitude <= maxLat,
    )
    .map((event) => publish(event, now, true));
  if (filters.sort === "popular") {
    const cutoff = now.getTime() - 7 * 86_400_000;
    const viewers = new Map<string, Set<string>>();
    for (const row of demoViews.values()) {
      if (row.createdAt < cutoff) continue;
      const keys = viewers.get(row.eventId) ?? new Set<string>();
      keys.add(row.viewer);
      viewers.set(row.eventId, keys);
    }
    const score = (item: EventResponse) => item.attendingCount * 3 + item.interestedCount * 2 + (viewers.get(item.id)?.size ?? 0);
    items.sort((a, b) => score(b) - score(a) || Date.parse(a.startAt) - Date.parse(b.startAt) || a.id.localeCompare(b.id));
  }
  return { items: items.slice(0, mapResultLimit), limit: mapResultLimit, truncated: items.length > mapResultLimit };
}

/** Events the demo user owns or is attending, plus requests that have not ended. */
export function listMyEvents(now = new Date(), scope?: string | null): EventMapResponse {
  const items = [...demoEvents, ...fixtures]
    .filter((event) => {
      if (viewerOwns(event)) return scope !== "participated";
      if (scope === "hosting") return false;
      const status = attendance.get(attendanceKey(event.id));
      if (status === "attending") return true;
      return status === "requested" && !hasEnded(event.endAt, now);
    })
    .map((event) => publish(event, now, true))
    .sort((a, b) => Number(Date.parse(a.startAt) <= now.getTime()) - Number(Date.parse(b.startAt) <= now.getTime())
      || Date.parse(a.startAt) - Date.parse(b.startAt));
  return { items, limit: mapResultLimit, truncated: false };
}

function parseBbox(value: string | null): readonly [number, number, number, number] | null {
  if (!value) return null;
  const parts = value.split(",");
  if (parts.length !== 4) return null;
  const numbers = parts.map((part) => Number(part.trim()));
  if (numbers.some((number) => !Number.isFinite(number))) return null;
  const minLng = numbers[0];
  const minLat = numbers[1];
  const maxLng = numbers[2];
  const maxLat = numbers[3];
  if (minLng === undefined || minLat === undefined || maxLng === undefined || maxLat === undefined) {
    return null;
  }
  if (minLng > maxLng || minLat > maxLat) return null;
  return [minLng, minLat, maxLng, maxLat];
}

type DemoComment = import("@happengo/api-client").components["schemas"]["CommentResponse"];
const demoComments = new Map<string, DemoComment[]>();

export function demoCommentResponse(method: string, url: URL, eventId: string, commentId?: string, value?: unknown) {
  const token = url.searchParams.get("shareToken");
  const event = readableDemoEvent(eventId, token);
  if (!event) return { status: 404 };
  if (!event.commentsEnabled && method === "GET" && !event.isOwner) {
    return { status: 200, data: { items: [], nextCursor: null } };
  }
  if (!event.commentsEnabled && method === "POST") return { status: 409, data: null, code: "comments_disabled" };
  const existing = demoComments.get(eventId) ?? (eventId === liveEventId ? [{
    id: "demo-comment-1", eventId, authorUserId: "demo-comment-author", moderationState: "none", authorDisplayName: "Ana",
    authorPhotoUrl: null, body: "See you there!", createdAt: event.startAt, phase: "during" as const, canDelete: false,
  }] : []);
  if (method === "GET") {
    const limit = Number(url.searchParams.get("limit") ?? 20);
    const cursor = url.searchParams.get("cursor");
    const start = cursor ? existing.findIndex((item) => item.id === cursor) + 1 : 0;
    if (!Number.isInteger(limit) || limit < 1 || limit > 50 || (cursor && start === 0)) return { status: 400 };
    const items = existing.slice(start, start + limit).map((comment) => comment.authorUserId === getDemoProfile().id
      ? { ...comment, authorPhotoUrl: getDemoProfile().avatarUrl, authorVerification: getDemoProfile().verification } : comment);
    return { status: 200, data: { items, nextCursor: start + limit < existing.length ? items.at(-1)?.id : null } };
  }
  if (method === "DELETE") {
    const comment = existing.find((item) => item.id === commentId);
    if (!comment) return { status: 404 };
    if (!comment.canDelete && !event.isOwner) return { status: 403 };
    demoComments.set(eventId, existing.filter((item) => item.id !== commentId));
    return { status: 204 };
  }
  if (event.cancelledAt) return { status: 409 };
  if (!event.isOwner && getDemoAttendance(eventId, token)?.status !== "attending") return { status: 403 };
  const body = typeof value === "string" ? value.trim() : "";
  if (!body || body.length > 1000) return { status: 400 };
  const createdAt = new Date().toISOString();
  const comment: DemoComment = {
    id: globalThis.crypto?.randomUUID?.() ?? `demo-comment-${Date.now()}-${Math.random()}`,
    eventId, authorUserId: getDemoProfile().id, moderationState: "none", authorDisplayName: getDemoProfile().displayName,
    authorPhotoUrl: getDemoProfile().avatarUrl ?? null, body, createdAt,
    phase: createdAt < event.startAt ? "before" : createdAt < event.endAt ? "during" : "after",
    canDelete: true,
  };
  demoComments.set(eventId, [comment, ...existing]);
  return { status: 201, data: comment };
}


export function getDemoPublicProfile(id: string): components["schemas"]["PublicProfileResponse"] | null {
  const role = demoRole();
  const self = role !== "signed-out" && id === getDemoProfile().id;
  const person = self ? getDemoProfile() : id === demoHostProfile.id ? demoHostProfile : null;
  if (!person || (!person.verification && role === "signed-out")) return null;
  const upcoming = listEvents("-180,-85,180,85").items.filter((item) => item.hostUserId === id && !item.cancelledAt).slice(0, 20);
  return { id, displayName: person.displayName, avatarUrl: person.avatarUrl ?? null, avatarLargeUrl: person.avatarUrl ?? null,
    verification: person.verification ?? null, bio: person.verification ? person.bio ?? null : null,
    category: person.verification ? person.category ?? null : null, websiteUrl: person.verification ? person.websiteUrl ?? null : null,
    links: person.verification ? person.links ?? null : null, publicAddress: person.verification ? person.publicAddress ?? null : null,
    upcomingEvents: upcoming, isSelf: self, canModerate: role !== "signed-out" && getDemoProfile().isModerator };
}
