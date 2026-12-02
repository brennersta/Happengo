import type { components } from "@happengo/api-client";
import { demoRole } from "./demoRole";

type Report = components["schemas"]["CreateReportRequest"];
type ReportResponse = components["schemas"]["ReportResponse"];
const filings: { key: string; createdAt: number }[] = [];
const reasons = new Set(["inappropriate_content", "spam_scam", "fake_misleading", "harassment_unsafe"]);
const targets = new Set(["event", "incident", "comment", "photo", "user"]);

export function fileDemoReport(report: Report): { status: number; data: ReportResponse | { code: string } } {
  if (demoRole() === "signed-out") return { status: 401, data: { code: "unauthorized" } };
  if (!targets.has(report.targetType) || !report.targetId || !reasons.has(report.reason)
    || (report.targetType === "user" && !report.contextEventId)) return { status: 400, data: { code: "invalid_report" } };
  const key = `${report.targetType}:${report.targetId}`;
  if (report.targetType === "user" && report.targetId === "demo-user") return { status: 403, data: { code: "own_content" } };
  const now = Date.now();
  if (filings.filter((entry) => entry.createdAt >= now - 86_400_000).length >= 5)
    return { status: 429, data: { code: "report_rate_limited" } };
  if (filings.some((entry) => entry.key === key)) return { status: 409, data: { code: "duplicate" } };
  filings.push({ key, createdAt: now });
  return { status: 201, data: { targetType: report.targetType, targetId: report.targetId, reason: report.reason,
    createdAt: new Date(now).toISOString(), reportCount: 1, priorityReview: false } };
}
