import { demoRole } from "./demoRole";
import { demoHostProfile, getDemoProfile } from "./profile";

export function demoModerationUsers(request: Request) {
  const profile = getDemoProfile();
  if (demoRole() === "signed-out") return new Response(null, { status: 401 });
  if (!profile.isModerator) return new Response(null, { status: 404 });
  const params = new URL(request.url).searchParams;
  const query = params.get("query")?.trim().toLowerCase() ?? "";
  const page = Number(params.get("page") ?? 1);
  if (!Number.isInteger(page) || page < 1 || query.length > 100) return new Response(null, { status: 400 });
  const pageSize = 50;
  const entries = [demoHostProfile, profile, ...Array.from({ length: 51 }, (_, index) => ({
    ...demoHostProfile, id: `demo-directory-${index}`, displayName: `Sample participant ${index + 1}`, verification: null,
  }))].filter((user) => user.displayName.toLowerCase().includes(query))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
  const items = entries.slice((page - 1) * pageSize, page * pageSize).map((user) => ({
    userId: user.id, displayName: user.displayName, avatarUrl: user.avatarUrl ?? null,
    verification: user.verification ?? null, isSuspended: user.isSuspended, isModerator: user.isModerator,
    createdAt: "2026-11-23T12:00:00Z", hostedEventCount: user.id === demoHostProfile.id ? 2 : 0,
  }));
  return Response.json({ items, page, pageSize, totalCount: entries.length }, { headers: { "Cache-Control": "no-store" } });
}
