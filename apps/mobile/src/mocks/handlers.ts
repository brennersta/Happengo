import type { WhenFilter } from "@/events/discoverFilters";
import { demoModerationUsers } from "./moderationUsers";
import { demoPendingRequests, demoVerificationResponse } from "./verificationRequests";
import { fileDemoReport } from "./demoReports";
import { demoRole, demoWriteProblem } from "./demoRole";
import { demoAdminStats } from "./adminStats";
import { addDemoPhoto, changeDemoSettings, eventDemoReactions, removeDemoPhoto, setDemoCover } from "./contract";
import { demoModerationAction, demoModerationQueue, demoModerationSummary, demoSuspendedUsers } from "./moderation";
import { http, HttpResponse } from "msw";
import { changeDemoVerification, getDemoProfile, saveDemoProfileInfo, setDemoAvatar, updateDemoAttendanceSharing, updateDemoDisplayName, type DemoProfileInfo } from "./profile";
import {
  acceptDemoInvite,
  createDemoInvite,
  demoInviteStatus,
  listDemoFriends,
  previewDemoInvite,
  removeDemoFriend,
  replaceDemoFriendTags,
  rotateDemoInvite,
} from "./friends";
import {
  demoCommentResponse,
  cancelDemoAttendance,
  cancelDemoEvent,
  createDemoEvent,
  editDemoEvent,
  decideDemoAttendance,
  getDemoAttendance,
  getDemoPendingRequests,
  getEvent,
  recordDemoView,
  getDemoPublicProfile,
  getSharedDemoEvent,
  revealDemoShareToken,
  setDemoInterest,
  isValidListDateFilter,
  listEvents,
  listMyEvents,
  requestDemoAttendance,
  type CreateEventRequest,
} from "./contract";
import { closeDemoIncident, createDemoIncident, getDemoIncident, listDemoIncidents, voteDemoIncident, type CreateIncident } from "./incidents";

function commentResponse(request: Request, eventId: string, commentId?: string, body?: unknown) {
  const result = demoCommentResponse(request.method, new URL(request.url), eventId, commentId, body);
  return result.status === 204 ? new HttpResponse(null, { status: 204 })
    : HttpResponse.json(result.data ?? { status: result.status }, { status: result.status });
}

export const handlers = [
  http.all("/v1/*", ({ request }) => {
    const denied = demoWriteProblem(request.method, new URL(request.url).pathname);
    if (denied) return HttpResponse.json(denied, { status: denied.status });
  }),
  http.all(/\/v1\/(me|moderation)\/verification-requests(?:\/.*)?$/, ({ request }) =>
    demoVerificationResponse(request, new URL(request.url).pathname)),
  http.get("/v1/users/:id", ({ params }) => {
    const item = getDemoPublicProfile(String(params.id));
    return item ? HttpResponse.json(item) : HttpResponse.json({}, { status: 404 });
  }),
  http.put("/v1/me/profile-info", async ({ request }) => {
    const result = saveDemoProfileInfo(await request.json() as DemoProfileInfo);
    return result ? HttpResponse.json(result) : HttpResponse.json({ code: "not_verified" }, { status: 409 });
  }),
  http.put("/v1/me/avatar", async ({ request }) => {
    if (demoRole() === "signed-out") return new HttpResponse(null, { status: 401 });
    const file = (await request.formData() as unknown as { get(name: string): unknown }).get("file");
    if (!(file instanceof Blob)) return new HttpResponse(null, { status: 400 });
    await setDemoAvatar(file);
    return new HttpResponse(null, { status: 204 });
  }),
  http.delete("/v1/me/avatar", async () => {
    if (demoRole() === "signed-out") return new HttpResponse(null, { status: 401 });
    await setDemoAvatar(null);
    return new HttpResponse(null, { status: 204 });
  }),
  http.post("/v1/events/:id/views", async ({ params, request }) => {
    const status = recordDemoView(String(params.id), await request.json().catch(() => null));
    return new HttpResponse(null, { status });
  }),
  http.get("/v1/events/:eventId/comments", ({ params, request }) => commentResponse(request, String(params.eventId))),
  http.post("/v1/events/:eventId/comments", async ({ params, request }) => {
    const { body } = await request.json() as { body?: unknown };
    return commentResponse(request, String(params.eventId), undefined, body);
  }),
  http.delete("/v1/events/:eventId/comments/:commentId", ({ params, request }) =>
    commentResponse(request, String(params.eventId), String(params.commentId))),
  http.post("/v1/reports", async ({ request }) => {
    const report = fileDemoReport(await request.json() as Parameters<typeof fileDemoReport>[0]);
    return HttpResponse.json(report.data, { status: report.status });
  }),
  http.get("/v1/admin/stats", () => getDemoProfile().isModerator ? HttpResponse.json(demoAdminStats()) : HttpResponse.json({}, { status: 404 })),
  http.get("/v1/moderation/queue", ({ request }) => HttpResponse.json(demoModerationQueue(new URL(request.url).searchParams))),
  http.get("/v1/moderation/summary", () => HttpResponse.json({ ...demoModerationSummary(), pendingVerificationRequests: demoPendingRequests() })),
  http.post("/v1/moderation/:target/:id/:action", async ({ params, request }) => {
    const body = await request.json() as { reason?: string; until?: string | null };
    if (String(params.target) === "users" && ["verify", "unverify", "remove-avatar", "clear-profile"].includes(String(params.action))) {
      const result = changeDemoVerification(String(params.id), String(params.action), body);
      return HttpResponse.json(result, { status: result.status });
    }
    const data = demoModerationAction(String(params.id), String(params.action), body.reason, body.until);
    return data ? HttpResponse.json(data) : HttpResponse.json({}, { status: 409 });
  }),
  http.get("/v1/incidents", ({ request }) => HttpResponse.json({ items: listDemoIncidents(new URL(request.url).searchParams.get("bbox")) })),
  http.post("/v1/incidents", async ({ request }) => {
    const result = createDemoIncident(await request.json() as CreateIncident);
    return result ? HttpResponse.json(result, { status: 201 }) : HttpResponse.json({ title: "Invalid incident", status: 400 }, { status: 400 });
  }),
  http.get("/v1/incidents/:id", ({ params }) => {
    const result = getDemoIncident(String(params.id));
    return result ? HttpResponse.json(result) : new HttpResponse(null, { status: 404 });
  }),
  http.post("/v1/incidents/:id/vote", async ({ params, request }) => {
    const body = await request.json() as { vote: "still_there" | "gone" };
    const result = voteDemoIncident(String(params.id), body.vote);
    return result ? HttpResponse.json(result) : new HttpResponse(null, { status: 409 });
  }),
  http.post("/v1/incidents/:id/close", ({ params }) => {
    const result = closeDemoIncident(String(params.id));
    return result ? HttpResponse.json(result) : new HttpResponse(null, { status: 404 });
  }),
  http.get("/v1/me", () => demoRole() === "signed-out" ? HttpResponse.json({}, { status: 401 }) : HttpResponse.json(getDemoProfile())),
  http.put("/v1/me/display-name", async ({ request }) => {
    const body = await request.json() as { displayName?: unknown };
    const profile = updateDemoDisplayName(body.displayName);
    return profile ? HttpResponse.json(profile) : HttpResponse.json({ title: "Invalid display name", status: 400 }, { status: 400 });
  }),
  http.put("/v1/me/attendance-sharing", async ({ request }) => {
    const body = await request.json() as { shareAttendanceWithFriends?: unknown };
    const profile = updateDemoAttendanceSharing(body.shareAttendanceWithFriends);
    return profile ? HttpResponse.json(profile) : HttpResponse.json({ title: "Invalid request", status: 400 }, { status: 400 });
  }),
  http.get("/v1/friends/invite", () => HttpResponse.json(demoInviteStatus())),
  http.post("/v1/friends/invite/rotate", () => HttpResponse.json(rotateDemoInvite())),
  http.post("/v1/friends/invite", () => {
    const issued = createDemoInvite();
    return issued ? HttpResponse.json(issued, { status: 201 }) : new HttpResponse(null, { status: 409 });
  }),
  http.get("/v1/friends/invites/:token", ({ params }) => {
    const result = previewDemoInvite(String(params.token));
    if (result === "self") return new HttpResponse(null, { status: 409 });
    if (result === "missing") return new HttpResponse(null, { status: 404 });
    return HttpResponse.json(result);
  }),
  http.post("/v1/friends/invites/:token/accept", ({ params }) => {
    const result = acceptDemoInvite(String(params.token));
    if (result === "self") return new HttpResponse(null, { status: 409 });
    if (result === "missing") return new HttpResponse(null, { status: 404 });
    return HttpResponse.json(result);
  }),
  http.put("/v1/friends/:userId/tags", async ({ params, request }) => {
    const body = await request.json() as { tags?: string[] | null };
    const updated = replaceDemoFriendTags(String(params.userId), body.tags ?? []);
    return updated ? HttpResponse.json(updated) : new HttpResponse(null, { status: 404 });
  }),
  http.delete("/v1/friends/:userId", ({ params }) => (
    removeDemoFriend(String(params.userId)) ? new HttpResponse(null, { status: 204 }) : new HttpResponse(null, { status: 404 })
  )),
  http.get("/v1/friends", () => HttpResponse.json(listDemoFriends())),
  http.get("/v1/events/shared/:token", ({ params }) => {
    const event = getSharedDemoEvent(String(params.token));
    return event ? HttpResponse.json(event) : new HttpResponse(null, { status: 404 });
  }),
  http.get("/v1/events/:id/share-link", ({ params }) => {
    const token = revealDemoShareToken(String(params.id));
    return token ? HttpResponse.json(token) : new HttpResponse(null, { status: 404 });
  }),
  http.put("/v1/events/:id/interest", async ({ params, request }) => {
    const body = request.body ? await request.json() as { shareToken?: string } : undefined;
    const token = body?.shareToken ?? new URL(request.url).searchParams.get("shareToken");
    return new HttpResponse(null, { status: setDemoInterest(String(params.id), true, token) });
  }),
  http.delete("/v1/events/:id/interest", ({ params, request }) => {
    const token = new URL(request.url).searchParams.get("shareToken");
    return new HttpResponse(null, { status: setDemoInterest(String(params.id), false, token) });
  }),
  http.get("/v1/events/:id/reactions", ({ params, request }) => {
    const result = eventDemoReactions(String(params.id), new URL(request.url).searchParams.get("shareToken"));
    return HttpResponse.json(result.data ?? {}, { status: result.status });
  }),
  http.put("/v1/events/:id/reactions", async ({ params, request }) => {
    const body = await request.json() as { reaction?: unknown };
    const result = eventDemoReactions(String(params.id), new URL(request.url).searchParams.get("shareToken"), body.reaction ?? null);
    return HttpResponse.json(result.data ?? {}, { status: result.status });
  }),
  http.get("/v1/events/:id/attendance/me", ({ params, request }) => {
    const response = getDemoAttendance(String(params.id), new URL(request.url).searchParams.get("shareToken"));
    return response ? HttpResponse.json(response) : new HttpResponse(null, { status: 404 });
  }),
  http.get("/v1/events/:id/attendance/requests", ({ params }) => {
    const response = getDemoPendingRequests(String(params.id));
    return response ? HttpResponse.json(response) : new HttpResponse(null, { status: 404 });
  }),
  http.post("/v1/events/:id/attendance", async ({ params, request }) => {
    const body = await request.json() as { shareToken?: string | null };
    const response = requestDemoAttendance(String(params.id), body.shareToken ?? null);
    return response ? HttpResponse.json(response) : new HttpResponse(null, { status: 409 });
  }),
  http.post("/v1/events/:id/attendance/cancel", ({ params }) => {
    const response = cancelDemoAttendance(String(params.id));
    return response ? HttpResponse.json(response) : new HttpResponse(null, { status: 409 });
  }),
  http.post("/v1/events/:id/attendance/requests/:userId/approve", ({ params }) => {
    const response = decideDemoAttendance(String(params.id), String(params.userId), "attending");
    return response ? HttpResponse.json(response) : new HttpResponse(null, { status: 409 });
  }),
  http.post("/v1/events/:id/attendance/requests/:userId/reject", ({ params }) => {
    const response = decideDemoAttendance(String(params.id), String(params.userId), "rejected");
    return response ? HttpResponse.json(response) : new HttpResponse(null, { status: 409 });
  }),
  http.delete("/v1/events/:id/attendance", ({ params }) => {
    const result = cancelDemoAttendance(String(params.id));
    return result ? HttpResponse.json(result) : HttpResponse.json({}, { status: 409 });
  }),
  http.post("/v1/moderation/events/:eventId/photos/:photoId/remove", async ({ params, request }) => {
    const body = await request.json() as { reason?: string };
    const result = demoModerationAction(String(params.photoId), "remove", body.reason);
    return result ? HttpResponse.json(result) : HttpResponse.json({}, { status: 409 });
  }),
  http.get("/v1/events/mine", ({ request }) => HttpResponse.json(listMyEvents(new Date(), new URL(request.url).searchParams.get("scope")))),
  http.get("/v1/moderation/users", ({ request }) => demoModerationUsers(request)),
  http.get("/v1/moderation/suspended-users", () => HttpResponse.json(demoSuspendedUsers())),
  http.post("/v1/events/:id/photos", async ({ params, request }) => {
    const file = (await request.formData() as unknown as { get(name: string): unknown }).get("file");
    const query = new URL(request.url).searchParams;
    const result = addDemoPhoto(String(params.id), file instanceof Blob ? file : null, query.get("shareToken") ?? undefined, query.get("asCover") === "true");
    return HttpResponse.json(result.data ?? { code: result.code }, { status: result.status });
  }),
  http.put("/v1/events/:id/photos/:photoId/cover", ({ params }) => {
    const event = setDemoCover(String(params.id), String(params.photoId));
    return event ? HttpResponse.json(event) : HttpResponse.json({}, { status: 404 });
  }),
  http.delete("/v1/events/:id/photos/:photoId", ({ params }) => {
    const event = removeDemoPhoto(String(params.id), String(params.photoId));
    return event ? HttpResponse.json(event) : HttpResponse.json({}, { status: 404 });
  }),
  http.put("/v1/events/:id/settings", async ({ params, request }) => {
    const event = changeDemoSettings(String(params.id), await request.json() as { photosEnabled: boolean; commentsEnabled: boolean });
    return event ? HttpResponse.json(event) : HttpResponse.json({}, { status: 404 });
  }),
  http.patch("/v1/events/:id", async ({ params, request }) => {
    const body = await request.json() as import("./contract").EditEventRequest;
    const event = editDemoEvent(String(params.id), body);
    return event ? HttpResponse.json(event) : new HttpResponse(null, { status: 409 });
  }),
  http.post("/v1/events/:id/cancel", ({ params }) => {
    const event = cancelDemoEvent(String(params.id));
    return event ? HttpResponse.json(event) : new HttpResponse(null, { status: 404 });
  }),
  http.get("/v1/events/:id", ({ params }) => {
    const event = getEvent(String(params.id));
    return event ? HttpResponse.json(event) : new HttpResponse(null, { status: 404 });
  }),
  http.get("/v1/events", ({ request }) => {
    const bbox = new URL(request.url).searchParams.get("bbox");
    if (!bbox) return new HttpResponse(null, { status: 400 });
    const params = new URL(request.url).searchParams;
    const when = params.get("when") ?? "now";
    const timeZoneId = params.get("timeZoneId") ?? "Europe/Tallinn";
    const sort = params.get("sort") ?? "time";
    if ((sort !== "time" && sort !== "popular") || !isValidListDateFilter(when, timeZoneId)) {
      return HttpResponse.json({
        type: "https://happengo.app/problems/invalid-date-range",
        title: "Invalid date range",
        status: 400,
        detail: "when must be now, today, weekend, or next7days, and timeZoneId must be a valid IANA time zone.",
      }, { status: 400, headers: { "Content-Type": "application/problem+json" } });
    }
    return HttpResponse.json(listEvents(bbox, new Date(), {
      tags: params.getAll("tags"),
      languages: params.getAll("languages"),
      happeningNow: params.get("happeningNow") === "true",
      when: when as WhenFilter,
      timeZoneId, sort,
    }));
  }),
  http.post("/v1/events", async ({ request }) => {
    const body = await request.json() as CreateEventRequest;
    const event = createDemoEvent(body);
    if (!event) return new HttpResponse(null, { status: 400 });
    return HttpResponse.json(event, { status: 201, headers: { Location: `/v1/events/${event.id}` } });
  }),
];
