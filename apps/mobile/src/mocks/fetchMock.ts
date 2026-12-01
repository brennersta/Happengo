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
  getSharedDemoEvent,
  revealDemoShareToken,
  setDemoInterest,
  isValidListDateFilter,
  listEvents,
  listMyEvents,
  requestDemoAttendance,
  type CreateEventRequest,
} from "./contract";
import { getDemoProfile, updateDemoAttendanceSharing, updateDemoDisplayName } from "./profile";
import { closeDemoIncident, createDemoIncident, getDemoIncident, listDemoIncidents, voteDemoIncident } from "./incidents";

let patched = false;

/** In-memory API for dev native builds and the static web demo. No service worker. */
export async function enableFetchMocks(): Promise<void> {
  if (patched) return;
  patched = true;
  const original = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const path = url.pathname;
    const comment = path.match(/^\/v1\/events\/([^/]+)\/comments(?:\/([^/]+))?$/);
    if (comment?.[1] && ["GET", "POST", "DELETE"].includes(request.method)) {
      const body = request.method === "POST" ? (await request.json() as { body?: unknown }).body : undefined;
      const result = demoCommentResponse(request.method, url, comment[1], comment[2], body);
      return result.status === 204 ? new Response(null, { status: 204 })
        : result.data ? Response.json(result.data, { status: result.status }) : problem(result.status);
    }

    if (request.method === "POST" && path === "/v1/reports") {
      const body = await request.json() as { targetType?: string; targetId?: string; reason?: string };
      return Response.json({ targetType: body.targetType, targetId: body.targetId, reason: body.reason, createdAt: new Date().toISOString(), reportCount: 1, priorityReview: false }, { status: 201 });
    }
    if (request.method === "GET" && path === "/v1/moderation/queue") return Response.json({ items: [
      { targetType: "event", targetId: "demo-event-1", title: "Harbour choir", category: null, description: "A short harbour rehearsal, open to anyone nearby.", address: "Tallinn, Estonia", reportCount: 3, priorityReview: true, latestReportedAt: new Date().toISOString(), reasons: ["spam_scam", "fake_misleading"], resolved: false },
      { targetType: "incident", targetId: "demo-incident-1", title: null, category: "fire", description: "Smoke visible above the industrial area.", address: "Tallinn, Estonia", reportCount: 1, priorityReview: false, latestReportedAt: new Date().toISOString(), reasons: ["inappropriate_content"], resolved: false },
    ] });
    const modIncident = path.match(/\/v1\/moderation\/incidents\/([^/]+)\/close$/);
    if (request.method === "POST" && modIncident?.[1]) return Response.json({ targetType: "incident", targetId: modIncident[1], action: "close_incident", reason: "Demo action", at: new Date().toISOString() });
    const modEvent = path.match(/\/v1\/moderation\/events\/([^/]+)\/hide$/);
    if (request.method === "POST" && modEvent?.[1]) return Response.json({ targetType: "event", targetId: modEvent[1], action: "hide_event", reason: "Demo action", at: new Date().toISOString() });

    const incidentVote = path.match(/\/v1\/incidents\/([^/]+)\/vote$/);
    if (request.method === "POST" && incidentVote?.[1]) {
      const body = await request.json() as { vote?: "still_there" | "gone" };
      const result = body.vote ? voteDemoIncident(incidentVote[1], body.vote) : null;
      return result ? Response.json(result) : problem(409);
    }
    const incidentClose = path.match(/\/v1\/incidents\/([^/]+)\/close$/);
    if (request.method === "POST" && incidentClose?.[1]) {
      const result = closeDemoIncident(incidentClose[1]);
      return result ? Response.json(result) : problem(404);
    }
    if (request.method === "GET" && path.endsWith("/v1/incidents")) {
      return Response.json({ items: listDemoIncidents(url.searchParams.get("bbox")) });
    }
    if (request.method === "POST" && path.endsWith("/v1/incidents")) {
      const body = await request.json() as import("./incidents").CreateIncident;
      const result = createDemoIncident(body);
      return result ? Response.json(result, { status: 201 }) : problem(400);
    }
    const incidentMatch = path.match(/\/v1\/incidents\/([^/]+)$/);
    if (request.method === "GET" && incidentMatch?.[1]) {
      const result = getDemoIncident(incidentMatch[1]);
      return result ? Response.json(result) : problem(404);
    }

    if (request.method === "GET" && path.endsWith("/v1/me")) {
      return Response.json(getDemoProfile());
    }
    if (request.method === "PUT" && path.endsWith("/v1/me/display-name")) {
      const body = await request.json() as { displayName?: unknown };
      const profile = updateDemoDisplayName(body.displayName);
      return profile ? Response.json(profile) : Response.json({
        type: "https://happengo.app/problems/invalid-profile",
        title: "Invalid profile",
        status: 400,
      }, { status: 400 });
    }
    if (request.method === "PUT" && path.endsWith("/v1/me/attendance-sharing")) {
      const body = await request.json() as { shareAttendanceWithFriends?: unknown };
      const profile = updateDemoAttendanceSharing(body.shareAttendanceWithFriends);
      return profile ? Response.json(profile) : Response.json({ title: "Invalid request", status: 400 }, { status: 400 });
    }

    if (request.method === "GET" && path.endsWith("/v1/friends/invite")) {
      return Response.json(demoInviteStatus());
    }
    if (request.method === "POST" && path.endsWith("/v1/friends/invite/rotate")) {
      return Response.json(rotateDemoInvite());
    }
    if (request.method === "POST" && path.endsWith("/v1/friends/invite")) {
      const issued = createDemoInvite();
      return issued ? Response.json(issued, { status: 201 }) : problem(409);
    }
    const accept = path.match(/\/v1\/friends\/invites\/([^/]+)\/accept$/);
    if (request.method === "POST" && accept?.[1]) {
      const result = acceptDemoInvite(decodeURIComponent(accept[1]));
      if (result === "self") return problem(409);
      if (result === "missing") return problem(404);
      return Response.json(result);
    }
    const preview = path.match(/\/v1\/friends\/invites\/([^/]+)$/);
    if (request.method === "GET" && preview?.[1]) {
      const result = previewDemoInvite(decodeURIComponent(preview[1]));
      if (result === "self") return problem(409);
      if (result === "missing") return problem(404);
      return Response.json(result);
    }
    const friendTags = path.match(/\/v1\/friends\/([^/]+)\/tags$/);
    if (request.method === "PUT" && friendTags?.[1]) {
      const body = await request.json() as { tags?: string[] | null };
      const updated = replaceDemoFriendTags(friendTags[1], body.tags ?? []);
      return updated ? Response.json(updated) : problem(404);
    }
    const friend = path.match(/\/v1\/friends\/([^/]+)$/);
    if (request.method === "DELETE" && friend?.[1]) {
      return removeDemoFriend(friend[1]) ? new Response(null, { status: 204 }) : problem(404);
    }
    if (request.method === "GET" && path.endsWith("/v1/friends")) {
      return Response.json(listDemoFriends());
    }

    const shared = path.match(/\/v1\/events\/shared\/([^/]+)$/);
    if (shared?.[1] && request.method === "GET") {
      const event = getSharedDemoEvent(shared[1]);
      return event ? Response.json(event) : problem(404);
    }
    const share = path.match(/\/v1\/events\/([^/]+)\/share-link$/);
    if (share?.[1] && request.method === "GET") {
      const token = revealDemoShareToken(share[1]);
      return token ? Response.json(token) : problem(404);
    }
    const interest = path.match(/\/v1\/events\/([^/]+)\/interest$/);
    if (interest?.[1] && (request.method === "PUT" || request.method === "DELETE")) {
      const body = request.method === "PUT" && request.body
        ? await request.json() as { shareToken?: string } : undefined;
      const status = setDemoInterest(interest[1], request.method === "PUT", body?.shareToken ?? url.searchParams.get("shareToken"));
      return status === 204 ? new Response(null, { status }) : problem(status);
    }
    const me = path.match(/\/v1\/events\/([^/]+)\/attendance\/me$/);
    if (request.method === "GET" && me?.[1]) {
      const response = getDemoAttendance(me[1], url.searchParams.get("shareToken"));
      return response ? Response.json(response) : new Response(null, { status: 404 });
    }
    const requests = path.match(/\/v1\/events\/([^/]+)\/attendance\/requests$/);
    if (request.method === "GET" && requests?.[1]) {
      const response = getDemoPendingRequests(requests[1]);
      return response ? Response.json(response) : new Response(null, { status: 404 });
    }
    const join = path.match(/\/v1\/events\/([^/]+)\/attendance$/);
    if (request.method === "POST" && join?.[1]) {
      const body = await request.json() as { shareToken?: string | null };
      const response = requestDemoAttendance(join[1], body.shareToken ?? null);
      return response ? Response.json(response) : new Response(null, { status: 409 });
    }
    const cancel = path.match(/\/v1\/events\/([^/]+)\/attendance\/cancel$/);
    if (request.method === "POST" && cancel?.[1]) {
      const response = cancelDemoAttendance(cancel[1]);
      return response ? Response.json(response) : new Response(null, { status: 409 });
    }
    const cancelEvent = path.match(/\/v1\/events\/([^/]+)\/cancel$/);
    if (request.method === "POST" && cancelEvent?.[1]) {
      const event = cancelDemoEvent(cancelEvent[1]);
      return event ? Response.json(event) : problem(404);
    }
    const decision = path.match(/\/v1\/events\/([^/]+)\/attendance\/requests\/([^/]+)\/(approve|reject)$/);
    if (request.method === "POST" && decision?.[1] && decision[2] && decision[3]) {
      const next = decision[3] === "approve" ? "attending" : "rejected";
      const response = decideDemoAttendance(decision[1], decision[2], next);
      return response ? Response.json(response) : new Response(null, { status: 409 });
    }
    if (request.method === "GET" && path.endsWith("/v1/events/mine")) {
      return Response.json(listMyEvents());
    }
    const eventEdit = path.match(/\/v1\/events\/([^/]+)$/);
    if (request.method === "PATCH" && eventEdit?.[1]) {
      const body = await request.json() as import("./contract").EditEventRequest;
      const event = editDemoEvent(eventEdit[1], body);
      return event ? Response.json(event) : problem(409);
    }
    if (request.method === "GET" && path.endsWith("/v1/events")) {
      const bbox = url.searchParams.get("bbox");
      if (!bbox) return new Response(null, { status: 400 });
      const when = url.searchParams.get("when") ?? "now";
      const timeZoneId = url.searchParams.get("timeZoneId") ?? "Europe/Tallinn";
      if (!isValidListDateFilter(when, timeZoneId)) {
        return Response.json({
          type: "https://happengo.app/problems/invalid-date-range",
          title: "Invalid date range",
          status: 400,
          detail: "when must be now, today, weekend, or next7days, and timeZoneId must be a valid IANA time zone.",
        }, { status: 400, headers: { "Content-Type": "application/problem+json" } });
      }
      return Response.json(listEvents(bbox, new Date(), {
        tags: url.searchParams.getAll("tags"),
        happeningNow: url.searchParams.get("happeningNow") === "true",
        when: when as "now" | "today" | "weekend" | "next7days",
        timeZoneId,
      }));
    }
    const eventMatch = path.match(/\/v1\/events\/([^/]+)$/);
    if (request.method === "GET" && eventMatch?.[1]) {
      const event = getEvent(eventMatch[1]);
      return event ? Response.json(event) : new Response(null, { status: 404 });
    }
    if (request.method === "POST" && path.endsWith("/v1/events")) {
      const body = await request.json() as CreateEventRequest;
      const event = createDemoEvent(body);
      if (!event) return new Response(null, { status: 400 });
      return Response.json(event, { status: 201, headers: { Location: `/v1/events/${event.id}` } });
    }
    return original(input, init);
  };
}

function problem(status: number): Response {
  return Response.json({
    type: status === 404 ? "https://happengo.app/problems/not-found" : "https://happengo.app/problems/invalid-friend",
    title: status === 404 ? "Not found" : "Friend invite conflict",
    status,
  }, { status });
}
