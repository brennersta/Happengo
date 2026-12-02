import { QueryClient } from "@tanstack/react-query";
import { exampleEvent } from "@/tour/tourDemo";
import { updateSavedEventLists } from "./updateSavedEventLists";
import type { EventMapResponse } from "./mapEvents";

const now = new Date("2026-12-01T10:00:00Z");
const base = { ...exampleEvent({ longitude: 24.7, latitude: 59.4 }, now.getTime(), "New event", "Tallinn"), id: "saved", isOwner: true };
const mapKey = ["discover-events", "24.5,59.2,24.9,59.6", "Europe/Tallinn", "", false, "now"] as const;
const mine = ["my-events", "hosting"];
const participated = ["my-events", "participated"];
const empty = { items: [], limit: 500, truncated: false };

test.each(["public", "friends_only", "unlisted"] as const)("inserts saved %s events into the appropriate caches", (visibility) => {
  const client = new QueryClient();
  client.setQueryData(mapKey, empty);
  client.setQueryData(participated, []);
  const event = { ...base, visibility };
  updateSavedEventLists(client, event, now);
  expect(client.getQueryData(mine)).toEqual([event]);
  expect(client.getQueryData(participated)).toEqual([]);
  expect(client.getQueryData<EventMapResponse>(mapKey)?.items).toEqual(visibility === "unlisted" ? [] : [event]);
  client.clear();
});

test("honors bounds, tags, live status and date windows and evicts an edit outside the result", () => {
  const client = new QueryClient();
  const outside = ["discover-events", "0,0,1,1", "Europe/Tallinn", "", false, "now"];
  const live = ["discover-events", mapKey[1], "Europe/Tallinn", "", true, "now"];
  const today = ["discover-events", mapKey[1], "Europe/Tallinn", "Music", false, "today"];
  const weekend = ["discover-events", mapKey[1], "Europe/Tallinn", "", false, "weekend"];
  for (const key of [mapKey, outside, live, today, weekend]) client.setQueryData(key, empty);

  updateSavedEventLists(client, base, now);
  for (const key of [outside, live, weekend]) expect(client.getQueryData(key)).toBe(empty);
  expect(client.getQueryData<EventMapResponse>(today)?.items).toEqual([base]);

  const edit = { ...base, title: "Edited", tags: ["Food"] as typeof base.tags };
  updateSavedEventLists(client, edit, now);
  expect(client.getQueryData<EventMapResponse>(today)?.items).toEqual([]);
  expect(client.getQueryData<EventMapResponse>(mapKey)?.items).toEqual([edit]);
  expect(client.getQueryData(mine)).toEqual([edit]);
  client.clear();
});
