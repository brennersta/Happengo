import { discoverDateWindow, discoverQuery, emptyDiscoverFilters, isCalendarDate } from "./discoverFilters";

test("omits unused filters from the viewport query", () => {
  expect(discoverQuery("24,59,25,60", emptyDiscoverFilters, "Europe/Tallinn")).toEqual({
    bbox: "24,59,25,60",
    timeZoneId: "Europe/Tallinn",
  });
});

test("sends selected tags, happening-now, and date-range filters", () => {
  expect(discoverQuery("24,59,25,60", { tags: ["Food", "Music"], languages: ["et", "ru"], happeningNow: true, when: "weekend" }, "America/Sao_Paulo")).toEqual({
    bbox: "24,59,25,60",
    timeZoneId: "America/Sao_Paulo",
    tags: ["Food", "Music"],
    languages: ["et", "ru"],
    happeningNow: true,
    when: "weekend",
  });
});

test("requests popularity independently of the date and tag filters", () => {
  expect(discoverQuery("24,59,25,60", { ...emptyDiscoverFilters, tags: ["Music"] }, "Europe/Tallinn", "popular"))
    .toEqual({ bbox: "24,59,25,60", timeZoneId: "Europe/Tallinn", tags: ["Music"], sort: "popular" });
});

test("custom dates use a local calendar day across a daylight saving transition", () => {
  const when = "2026-03-29";
  expect(isCalendarDate(when)).toBe(true);
  expect(isCalendarDate("2026-02-29")).toBe(false);
  expect(discoverQuery("24,59,25,60", { ...emptyDiscoverFilters, when }, "Europe/Tallinn").when).toBe(when);
  expect(discoverDateWindow(new Date("2026-03-25T10:00:00Z"), when, "Europe/Tallinn")).toEqual({
    start: Date.parse("2026-03-28T22:00:00Z"),
    end: Date.parse("2026-03-29T21:00:00Z"),
  });
});
