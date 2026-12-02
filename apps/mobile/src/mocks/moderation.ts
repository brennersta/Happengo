import type { components } from "@happengo/api-client";

type QueueItem = components["schemas"]["ModerationQueueItem"];

const items: QueueItem[] = [
  { targetType: "event", targetId: "demo-event-1", title: "Harbour choir", category: null,
    description: "A short harbour rehearsal, open to anyone nearby.", address: "Tallinn, Estonia",
    reportCount: 3, totalReportCount: 3, priorityReview: true, latestReportedAt: "2026-12-01T10:00:00Z",
    reasons: ["spam_scam", "fake_misleading"], resolved: false, hiddenSource: "auto_reports" },
  { targetType: "incident", targetId: "demo-incident-1", title: null, category: "fire",
    description: "Smoke visible above the industrial area.", address: "Tallinn, Estonia",
    reportCount: 1, totalReportCount: 1, priorityReview: false, latestReportedAt: "2026-12-01T09:00:00Z",
    reasons: ["inappropriate_content"], resolved: false, hiddenSource: null },
];

export function demoModerationQueue(query: URLSearchParams) {
  const resolved = query.get("status") === "resolved";
  const type = query.get("type");
  return { items: items.filter((item) => item.resolved === resolved && (!type || item.targetType === type)) };
}

export function demoModerationSummary() {
  const open = items.filter((item) => !item.resolved);
  return { openItems: open.length, priorityItems: open.filter((item) => item.priorityReview).length };
}

export function demoModerationAction(id: string, action: string, reason: string | undefined) {
  const item = items.find((item) => item.targetId === id);
  const storedAction = action === "hide" && item?.targetType === "event" ? "hide_event"
    : action === "close" && item?.targetType === "incident" ? "close_incident"
    : action === "dismiss" ? "dismiss_reports" : null;
  if (!item || !storedAction || !reason?.trim() || (item.resolved && !(action === "dismiss" && item.hiddenSource))) {
    return null;
  }
  item.resolved = true;
  item.priorityReview = false;
  item.reportCount = 0;
  item.hiddenSource = action === "hide" ? "moderator" : null;
  return { targetType: item.targetType, targetId: id, action: storedAction, reason, at: new Date().toISOString() };
}
