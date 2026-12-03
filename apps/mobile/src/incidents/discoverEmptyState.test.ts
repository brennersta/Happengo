import { discoverEmptyState } from "./discoverEmptyState";

test("empty invitations respect the current kind, filters, tour and query state", () => {
  const base = { tour: false, kind: "events", filtered: false, count: 0, events: "success", incidents: "pending" } as const;
  expect(discoverEmptyState(base)).toBe("invite");
  expect(discoverEmptyState({ ...base, kind: "all" })).toBe("loading");
  expect(discoverEmptyState({ ...base, incidents: "error" })).toBe("invite");
  expect(discoverEmptyState({ ...base, kind: "all", incidents: "error" })).toBe("error");
  expect(discoverEmptyState({ ...base, kind: "all", incidents: "success", count: 1 })).toBe("none");
  expect(discoverEmptyState({ ...base, kind: "all", incidents: "success" })).toBe("invite");
  expect(discoverEmptyState({ ...base, kind: "incidents", incidents: "success" })).toBe("incidentsEmpty");
  expect(discoverEmptyState({ ...base, filtered: true })).toBe("noMatches");
  expect(discoverEmptyState({ ...base, tour: true })).toBe("none");
});
