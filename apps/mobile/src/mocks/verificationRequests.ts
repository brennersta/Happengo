import { demoRole } from "./demoRole";
import { getDemoProfile } from "./profile";

type Fields = { type: string; label: string; message: string; proofUrl: string };
type Row = Fields & { id: string; userId: string; status: string; createdAt: string; decidedAt: string | null; decisionReason: string | null };
let row: Row | undefined;

export function demoPendingRequests() {
  return row?.status === "pending" ? 1 : 0;
}

export async function demoVerificationResponse(request: Request, path: string): Promise<Response | undefined> {
  const review = path.match(/^\/v1\/moderation\/verification-requests(?:\/([^/]+)\/(approve|reject))?$/);
  const own = path === "/v1/me/verification-requests" || path === "/v1/me/verification-requests/latest";
  if (!review && !own) return;
  const profile = getDemoProfile();
  const status = (code: number) => new Response(null, { status: code });
  const requester = ({ id, type, label, message, status, createdAt, decidedAt, decisionReason }: Row) =>
    ({ id, type, label, message, status, createdAt, decidedAt, decisionReason: status === "rejected" ? decisionReason : null });
  if (review) {
    if (!profile.isModerator || demoRole() === "signed-out") return status(404);
    if (request.method === "GET") {
      const filter = new URL(request.url).searchParams.get("status") ?? "pending";
      return Response.json(row?.status === filter ? [{ ...row, displayName: "Demo requester", avatarUrl: null, verification: null }] : []);
    }
    const input = await request.json() as { reason?: string };
    if (!input.reason?.trim()) return status(400);
    if (!row || row.id !== review[1] || row.status !== "pending" || row.userId === profile.id) return status(409);
    row = { ...row, status: review[2] === "approve" ? "approved" : "rejected", decisionReason: input.reason, decidedAt: new Date().toISOString() };
    return status(204);
  }
  if (demoRole() === "signed-out") return status(401);
  const previous = row?.userId === profile.id ? row : undefined;
  if (request.method === "GET") return previous ? Response.json(requester(previous)) : status(204);
  if (profile.verification || previous?.status === "pending") return Response.json({
    code: profile.verification ? "already_verified" : "already_pending",
  }, { status: 409 });
  if (previous?.status === "rejected" && previous.decidedAt && Date.parse(previous.decidedAt) + 172_800_000 > Date.now())
    return Response.json({ code: "cooldown" }, { status: 409 });
  const input = await request.json() as Partial<Fields>;
  if (!input.type || !input.label || !input.message || !input.proofUrl) return status(400);
  row = { ...input as Fields, id: "demo-verification-request", userId: profile.id, status: "pending",
    createdAt: new Date().toISOString(), decidedAt: null, decisionReason: null };
  return Response.json(requester(row), { status: 201 });
}
