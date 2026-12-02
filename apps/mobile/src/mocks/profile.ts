import type { components } from "@happengo/api-client";
import { demoRole, demoSuspended } from "./demoRole";
export type DemoVerification = components["schemas"]["VerificationBadge"];
export type DemoProfileInfo = components["schemas"]["ProfileInfoRequest"];
export interface DemoProfile {
  id: string;
  displayName: string;
  shareAttendanceWithFriends: boolean;
  isModerator: boolean;
  isSuspended: boolean;
  suspendedUntil: string | null;
  avatarUrl?: string | null;
  verification?: DemoVerification | null;
  bio?: string | null;
  category?: string | null;
  websiteUrl?: string | null;
  links?: string[] | null;
  publicAddress?: string | null;
}

const avatarStorageKey = "happengo.demo.avatar";

const profile: DemoProfile = { id: "demo-user", displayName: "Demo User", shareAttendanceWithFriends: true, isModerator: true, isSuspended: false, suspendedUntil: null };

export function getDemoProfile(): DemoProfile {
  const role = demoRole();
  let avatarUrl = profile.avatarUrl;
  if (avatarUrl === undefined && typeof window !== "undefined") {
    try { avatarUrl = window.sessionStorage.getItem(avatarStorageKey); } catch { /* browser storage is optional */ }
  }
  return { ...profile, avatarUrl, id: role === "attending" ? "demo-attendee" : profile.id,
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


export const demoHostProfile: DemoProfile = {
  ...profile, id: "demo-host", displayName: "Demo Host", isModerator: false,
  verification: { type: "business", label: "Restaurant" }, bio: "Meet up by the harbour.",
};

export async function setDemoAvatar(file: Blob | null) {
  if (profile.avatarUrl?.startsWith("blob:") && typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(profile.avatarUrl);
  if (file && typeof window !== "undefined" && typeof FileReader !== "undefined") {
    profile.avatarUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  } else {
    profile.avatarUrl = file && typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : null;
  }
  if (typeof window !== "undefined") {
    try {
      if (profile.avatarUrl) window.sessionStorage.setItem(avatarStorageKey, profile.avatarUrl);
      else window.sessionStorage.removeItem(avatarStorageKey);
    } catch { /* the in-memory avatar still works */ }
  }
}

export function saveDemoProfileInfo(info: DemoProfileInfo) {
  if (!profile.verification) return null;
  Object.assign(profile, info);
  return getDemoProfile();
}

export function changeDemoVerification(id: string, action: string, body: { type?: string | null; label?: string | null; reason?: string | null }) {
  if (!getDemoProfile().isModerator) return { status: 404 };
  if (id !== demoHostProfile.id) return { status: 409 };
  if (action === "verify" && body.type && body.label) demoHostProfile.verification = { type: body.type, label: body.label };
  if (action === "unverify") demoHostProfile.verification = null;
  if (action === "remove-avatar") demoHostProfile.avatarUrl = null;
  if (action === "clear-profile") Object.assign(demoHostProfile, { bio: null, category: null, websiteUrl: null, links: null, publicAddress: null });
  return { status: 200, action, reason: body.reason };
}
