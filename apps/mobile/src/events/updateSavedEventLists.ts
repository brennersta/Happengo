import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { discoverDateWindow } from "./discoverFilters";
import { isHappeningNow } from "./liveState";
import type { EventMapResponse, MapEvent } from "./mapEvents";

export function updateSavedEventLists(client: QueryClient, saved: MapEvent, now = new Date()) {
  const listItem = { ...saved, photos: (saved.photos ?? []).slice(0, 1) };
  for (const [key, items] of client.getQueriesData<MapEvent[]>({ queryKey: ["my-events"] })) {
    if (key[1] === "participated" || !saved.isOwner) {
      if (items?.some((item) => item.id === saved.id)) client.setQueryData(key, replace(items, listItem));
    } else {
      client.setQueryData(key, replace(items ?? [], listItem));
    }
  }
  if (saved.isOwner && !client.getQueryData(["my-events", "hosting"])) {
    client.setQueryData(["my-events", "hosting"], [listItem]);
  }

  for (const [key, data] of client.getQueriesData<EventMapResponse>({ queryKey: ["discover-events"] })) {
    if (!data) continue;
    if (matches(key, saved, now)) {
      if (key[6] === "popular") {
        // Only the server knows the score. Preserve the existing order until refetch.
        if (data.items.some((event) => event.id === saved.id)) {
          client.setQueryData(key, { ...data, items: replace(data.items, listItem) });
        } else if (data.items.length < data.limit) {
          client.setQueryData(key, { ...data, items: [...data.items, listItem] });
        }
        continue;
      }
      const updated = replace(data.items, listItem).sort((a, b) =>
        Number(Date.parse(a.startAt) > now.getTime()) - Number(Date.parse(b.startAt) > now.getTime())
        || Date.parse(a.startAt) - Date.parse(b.startAt)
        || a.id.localeCompare(b.id));
      client.setQueryData(key, {
        ...data,
        items: updated.slice(0, data.limit),
        truncated: data.truncated || updated.length > data.limit,
      });
    } else if (data.items.some((event) => event.id === saved.id)) {
      client.setQueryData(key, { ...data, items: data.items.filter((event) => event.id !== saved.id) });
    }
  }
}

function replace(items: MapEvent[], event: MapEvent) {
  return items.some((item) => item.id === event.id)
    ? items.map((item) => item.id === event.id ? event : item)
    : [event, ...items];
}

function matches(key: QueryKey, event: MapEvent, now: Date) {
  const [, bbox, zone, tags, happeningNow, when, , languages] = key;
  if (typeof bbox !== "string" || typeof zone !== "string" || typeof tags !== "string"
    || (when !== "now" && when !== "today" && when !== "weekend" && when !== "next7days")) return false;
  if (event.visibility !== "public" && (event.visibility !== "friends_only" || !event.isOwner)) return false;
  if ((event.moderationState && event.moderationState !== "none") || event.cancelledAt || Date.parse(event.endAt) <= now.getTime()) return false;
  if (tags && !event.tags.some((tag) => tags.split(",").includes(tag))) return false;
  if (typeof languages === "string" && languages && !event.languages?.some((language) => languages.split(",").includes(language))) return false;
  if (happeningNow && !isHappeningNow(event.startAt, event.endAt, now)) return false;
  const [west, south, east, north] = bbox.split(",").map(Number);
  if (west === undefined || south === undefined || east === undefined || north === undefined ||
    !(event.longitude >= west && event.longitude <= east && event.latitude >= south && event.latitude <= north)) return false;
  const window = discoverDateWindow(now, when, zone);
  return when === "now" || (window !== null &&
    Date.parse(event.startAt) < window.end && Date.parse(event.endAt) > window.start);
}
