export type FriendsGoing = {
  count: number;
  names: readonly string[];
};

export type AttendanceView = {
  attendingCount: number;
  friendsGoing: FriendsGoing | null;
};

/** Attendees and the friends line share one snapshot, so the friends cannot outnumber the attendees. */
export function attendanceView(input: {
  attendingCount: number;
  friendsGoing?: FriendsGoing | null;
}): AttendanceView {
  const reported = whole(input.attendingCount);
  const raw = input.friendsGoing;
  if (!raw) return { attendingCount: reported, friendsGoing: null };
  const names = raw.names.map((name) => name.trim()).filter((name) => name.length > 0).slice(0, 3);
  const friends = Math.max(whole(raw.count), names.length);
  if (friends === 0) return { attendingCount: reported, friendsGoing: null };
  return {
    attendingCount: Math.max(reported, friends),
    friendsGoing: { count: friends, names },
  };
}

export function attendanceCountsMessage(
  translate: (key: string, options: { count: number }) => string,
  event: Parameters<typeof attendanceView>[0] & { interestedCount?: number; imported?: boolean | null },
): string {
  const attending = translate(event.imported ? "eventDetail.planningCount" : "eventDetail.attendingCount", { count: attendanceView(event).attendingCount });
  const interested = translate("eventDetail.interestedCount", { count: whole(event.interestedCount ?? 0) });
  return `${attending} · ${interested}`;
}

export function friendsGoingMessage(
  translate: (key: string, options: { name?: string; count?: number }) => string,
  friends: FriendsGoing | null,
): string | null {
  if (!friends || friends.count <= 0) return null;
  const name = friends.names[0];
  if (friends.count === 1) {
    return name
      ? translate("eventDetail.friendGoingOne", { name })
      : translate("eventDetail.friendsGoingGeneric", { count: 1 });
  }
  return name
    ? translate("eventDetail.friendsGoingOthers", { name, count: friends.count - 1 })
    : translate("eventDetail.friendsGoingGeneric", { count: friends.count });
}

function whole(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}
