import type { MapEvent } from "@/events/mapEvents";
import { isHappeningNow } from "@/events/liveState";
import type { DiscoverItem } from "@/incidents/discoverItems";

export const samePlaceRadiusMeters = 25;

type PlaceEvent = Pick<MapEvent, "id" | "latitude" | "longitude" | "startAt" | "endAt">;

export function groupSamePlaceEvents<T extends PlaceEvent>(items: readonly ({ kind: "event"; value: T } | Extract<DiscoverItem, { kind: "incident" }>)[], now: Date) {
  const events = items.flatMap((item) => item.kind === "event" ? [item.value] : [])
    .sort((a, b) => a.id.localeCompare(b.id));
  const places: { anchor: T; events: T[] }[] = [];
  for (const event of events) {
    // Every pair stays within the radius, so a chain of venues cannot merge into one pin.
    const place = places.find(({ events }) => events.every((member) => withinSamePlace(member, event)));
    if (place) place.events.push(event);
    else places.push({ anchor: event, events: [event] });
  }
  return places.map(({ anchor, events }) => {
    events.sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt) || a.id.localeCompare(b.id));
    const first = events.find((event) => isHappeningNow(event.startAt, event.endAt, now)) ?? events[0]!;
    return { anchor, events, first };
  });
}

function withinSamePlace(a: PlaceEvent, b: PlaceEvent): boolean {
  const radians = Math.PI / 180;
  const latitude = (b.latitude - a.latitude) * radians;
  const longitude = (b.longitude - a.longitude) * radians;
  const haversine = Math.sin(latitude / 2) ** 2 +
    Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.sin(longitude / 2) ** 2;
  const distance = 2 * 6_371_000 * Math.asin(Math.sqrt(Math.min(1, haversine)));
  return distance <= samePlaceRadiusMeters;
}
