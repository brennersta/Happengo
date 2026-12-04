import type { Incident } from "@/incidents/discoverItems";
import { groupSamePlaceEvents, samePlaceRadiusMeters } from "./samePlaceEvents";

const now = new Date("2026-12-04T12:00:00Z");
const degreesPerMeterAtEquator = 180 / (Math.PI * 6_371_000);

function event(id: string, meters: number, startInMinutes = 30, endInMinutes = 90) {
  return {
    kind: "event" as const,
    value: {
      id, latitude: 0, longitude: meters * degreesPerMeterAtEquator,
      startAt: new Date(+now + startInMinutes * 60_000).toISOString(),
      endAt: new Date(+now + endInMinutes * 60_000).toISOString(),
    },
  };
}

test("groups identical coordinates and events 20 m apart, but keeps 30 m apart separate", () => {
  expect(samePlaceRadiusMeters).toBe(25);
  const groups = groupSamePlaceEvents([event("a", 0), event("b", 0), event("c", 20), event("d", 30)], now);
  expect(groups.map(({ events }) => events.map(({ id }) => id))).toEqual([["a", "b", "c"], ["d"]]);
});

test("incidents at the same coordinates do not join the event group", () => {
  const incident = { id: "incident", latitude: 0, longitude: 0 } as Incident;
  const [place] = groupSamePlaceEvents([event("a", 0), { kind: "incident", value: incident }, event("b", 0)], now);
  expect(place?.events.map(({ id }) => id)).toEqual(["a", "b"]);
});

test("uses the earliest live event first and keeps the remaining events in start order", () => {
  const [place] = groupSamePlaceEvents([
    event("a", 0, 60), event("b", 0, -30), event("c", 0, 20), event("d", 0, -60, 0), event("e", 0, -40),
  ], now);
  expect(place?.anchor.id).toBe("a");
  expect(place?.first.id).toBe("e");
  expect(place?.events.map(({ id }) => id)).toEqual(["d", "e", "b", "c", "a"]);
  expect(groupSamePlaceEvents([event("a", 0, 60), event("c", 0, 20)], now)[0]?.first.id).toBe("c");
});
