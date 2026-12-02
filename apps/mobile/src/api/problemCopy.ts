export function problemCode(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") return error.code;
  return fallback;
}

export function problemMessageKey(code: string | undefined, fallback: string): string {
  switch (code) {
    case "own_content": return "reports.ownContent";
    case "report_rate_limited": return "reports.rateLimited";
    case "account_suspended": return "suspension.writeError";
    case "photo_limit": return "photos.full";
    case "invalid_photo": return "photos.invalid";
    case "not_participant": return "photos.notParticipant";
    case "photos_disabled": return "photos.disabled";
    case "event_cancelled": return "photos.cancelled";
    case "upload_window_closed": return "photos.closed";
    case "comments_disabled": return "comments.disabled";
    default: return fallback;
  }
}
