import type { components } from "@happengo/api-client";
import { EVENT_TAGS } from "@/map/markerStyle";
import { durationLabels } from "@/events/adminStats";

export function demoAdminStats(): components["schemas"]["AdminStatsResponse"] {
  const now = new Date();
  return {
    generatedAt: now.toISOString(),
    users: { total: 128, new7d: 9, new30d: 32, suspendedNow: 1, moderators: 1 },
    activeUsers: { last5m: 3, last15m: 7, last24h: 24, last7d: 71 },
    events: {
      total: 46, activeNow: 4, cancelled: 2, hidden: 1,
      createdPerDay: Array.from({ length: 30 }, (_, day) => ({
        date: new Date(now.getTime() - (29 - day) * 86_400_000).toISOString().slice(0, 10),
        count: day % 5,
      })),
      byTag: EVENT_TAGS.map((tag, index) => ({ tag, count: 10 - index })),
      byVisibility: { public: 24, unlisted: 13, friendsOnly: 9 },
      duration: { buckets: Object.keys(durationLabels).map((key, index) => ({ key, count: index + 1 })), medianMinutes: 120 },
      withPhotos: 15, photosTotal: 39, photosHidden: 2, photosByAttendees: 13, photosDisabled: 3, commentsDisabled: 5,
    },
    importedCoverage: [
      { source: "Fienta", organiser: "Eesti Kontsert", events: 3, previewOpens: 48, pageViews: 23, attendances: 8, interests: 12 },
    ],
    engagement: { attendances: 157, interests: 55, comments: 38, avgAttendancePerEvent: 3.41, avgInterestPerEvent: 1.2 },
    incidents: { total: 8, activeNow: 3, byCategory: [
      { category: "fire", count: 3 }, { category: "traffic_collision", count: 2 }, { category: "other", count: 3 },
    ] },
    reports: {
      openItems: 7, priorityItems: 3, openByTargetType: { event: 2, incident: 1, comment: 1, photo: 2, user: 1 },
      autoHiddenNow: { events: 1, comments: 0, photos: 2 }, resolved30d: 9, reportsFiled24h: 6,
    },
  };
}
