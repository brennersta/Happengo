import type { components } from "@happengo/api-client";

type QueueItem = components["schemas"]["ModerationQueueItem"];
type Subject = QueueItem["subject"];

const subject: Subject = { userId: "demo-moderation-subject", displayName: "Demo host", isSuspended: false, suspendedUntil: null, isModerator: false };
const image: NonNullable<QueueItem["photo"]> = {
  id: "demo-moderation-photo", url: "/icon-512.png", thumbUrl: "/icon-512.png", width: 512, height: 512,
  uploadedAt: "2026-12-01T10:00:00Z", moderationState: "under_review", uploadedByUserId: subject.userId,
  uploadedByDisplayName: subject.displayName, canDelete: false,
};
function item(targetType: QueueItem["targetType"], targetId: string, count: number, patch: Partial<QueueItem>): QueueItem {
  return {
    targetType, targetId, reportCount: count, openReportCount: count, totalReportCount: count, priorityReview: count >= 3, subject,
    isHidden: false, isClosed: false, status: "open", eventId: null, eventTitle: null, commentBody: null, commentCreatedAt: null,
    contextEventId: null, contextEventTitle: null, photos: [], photo: null, hostDisplayName: null,
    title: null, category: null, description: null, address: null, latestReportedAt: "2026-12-01T10:00:00Z",
    reasons: ["spam_scam"], resolved: false, hiddenSource: null, ...patch,
  };
}

let items = [
  item("event", "demo-event-1", 3, { title: "Harbour choir", description: "A short harbour rehearsal.", address: "Tallinn, Estonia",
    hiddenSource: "auto_reports", isHidden: true, photos: [image] }),
  item("incident", "demo-incident-1", 1, { category: "fire", description: "Smoke above the industrial area.", address: "Tallinn, Estonia" }),
  item("comment", "demo-comment-queue", 2, { eventId: "demo-event-1", eventTitle: "Harbour choir", commentBody: "This comment is awaiting review." }),
  item("photo", image.id, 3, { eventId: "demo-event-1", eventTitle: "Harbour choir", hostDisplayName: "Ana", photo: image,
    hiddenSource: "auto_reports", isHidden: true }),
  item("user", subject.userId, 1, { contextEventId: "demo-event-1", contextEventTitle: "Harbour choir" }),
];

const suspended = new Map<string, components["schemas"]["SuspendedUserResponse"]>();
export const demoSuspendedUsers = () => [...suspended.values()];

export function demoModerationQueue(query: URLSearchParams) {
  const resolved = query.get("status") === "resolved";
  const type = query.get("type");
  return { items: items.filter((row) => row.resolved === resolved && (!type || row.targetType === type))
    .sort((a, b) => Number(b.priorityReview) - Number(a.priorityReview)) };
}

export function demoModerationSummary() {
  const open = items.filter((row) => !row.resolved);
  return { openItems: open.length, priorityItems: open.filter((row) => row.priorityReview).length };
}

export function demoModerationAction(id: string, action: string, reason: string | undefined, until?: string | null) {
  const row = items.find((item) => item.targetId === id);
  if (!row || !reason?.trim()) return null;
  const storedAction = action === "hide" && (row.targetType === "event" || row.targetType === "comment") ? `hide_${row.targetType}`
    : action === "close" && row.targetType === "incident" ? "close_incident"
    : action === "remove" && row.targetType === "photo" ? "remove_photo"
    : action === "suspend" && row.targetType === "user" ? "suspend_user"
    : action === "unsuspend" && row.targetType === "user" ? "unsuspend_user"
    : action === "dismiss" ? "dismiss_reports" : null;
  if (!storedAction) return null;
  const at = new Date().toISOString();
  if (action === "suspend") {
    if (!row.subject || row.subject.isModerator || row.subject.isSuspended) return null;
    row.subject.isSuspended = true;
    row.subject.suspendedUntil = until ?? null;
    suspended.set(id, { userId: id, displayName: row.subject.displayName, suspendedAt: at, suspendedUntil: until ?? null, reason });
  } else if (action === "unsuspend") {
    if (!row.subject || !suspended.delete(id)) return null;
    row.subject.isSuspended = false;
    row.subject.suspendedUntil = null;
    return { targetType: row.targetType, targetId: id, action: storedAction, reason, at };
  } else if (row.resolved && !(action === "dismiss" && row.hiddenSource)) return null;
  row.resolved = true;
  row.status = "resolved";
  row.priorityReview = false;
  row.reportCount = 0;
  row.openReportCount = 0;
  row.hiddenSource = action === "hide" ? "moderator" : null;
  row.isHidden = row.hiddenSource !== null;
  if (action === "close") row.isClosed = true;
  if (action === "remove") {
    items = items.filter((item) => item.targetId !== id);
    for (const item of items) item.photos = item.photos.filter((photo) => photo.id !== id);
  }
  return { targetType: row.targetType, targetId: id, action: storedAction, reason, at };
}
