import { demoRole, demoSuspended } from "./demoRole";
export interface DemoProfile {
  id: string;
  displayName: string;
  shareAttendanceWithFriends: boolean;
  isModerator: boolean;
  isSuspended: boolean;
  suspendedUntil: string | null;
}

const profile: DemoProfile = { id: "demo-user", displayName: "Demo User", shareAttendanceWithFriends: true, isModerator: true, isSuspended: false, suspendedUntil: null };

export function getDemoProfile(): DemoProfile {
  const role = demoRole();
  return { ...profile, id: role === "attending" ? "demo-attendee" : profile.id,
    isModerator: role === null || role === "moderator", isSuspended: demoSuspended() };
}

export function updateDemoDisplayName(value: unknown): DemoProfile | null {
  if (typeof value !== "string") return null;
  const displayName = value.trim();
  if (displayName.length < 1 || displayName.length > 40) return null;
  profile.displayName = displayName;
  return getDemoProfile();
}

export function updateDemoAttendanceSharing(value: unknown): DemoProfile | null {
  if (typeof value !== "boolean") return null;
  profile.shareAttendanceWithFriends = value;
  return getDemoProfile();
}
