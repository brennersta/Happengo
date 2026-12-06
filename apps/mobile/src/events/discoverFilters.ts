import type { EventTag } from "@/map/markerStyle";
import { localDateTimeToIso, localTimeZone } from "./createEventForm";

export type DiscoverSort = "time" | "popular";

type CalendarDate = `${number}-${number}-${number}`;
export type WhenFilter = "now" | "today" | "weekend" | "next7days" | CalendarDate;

export function isCalendarDate(value: string): value is CalendarDate {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000") || value === "9999-12-31") return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export type DiscoverFilters = {
  tags: EventTag[];
  languages: string[];
  happeningNow: boolean;
  when: WhenFilter;
};

export const emptyDiscoverFilters: DiscoverFilters = { tags: [], languages: [], happeningNow: false, when: "now" };

export function discoverQuery(bbox: string, filters: DiscoverFilters, timeZoneId = localTimeZone(), sort: DiscoverSort = "time"): {
  bbox: string;
  tags?: EventTag[];
  languages?: string[];
  happeningNow?: boolean;
  when?: WhenFilter;
  timeZoneId: string;
  sort?: DiscoverSort;
} {
  return {
    bbox,
    timeZoneId,
    ...(sort === "popular" ? { sort } : {}),
    ...(filters.languages.length > 0 ? { languages: filters.languages } : {}),
    ...(filters.tags.length > 0 ? { tags: filters.tags } : {}),
    ...(filters.happeningNow ? { happeningNow: true } : {}),
    ...(filters.when !== "now" ? { when: filters.when } : {}),
  };
}

export function discoverDateWindow(now: Date, when: WhenFilter, timeZoneId: string): { start: number; end: number } | null {
  if (when === "now") return null;
  let parts: Record<string, string>;
  try {
    parts = Object.fromEntries(new Intl.DateTimeFormat("en", {
      timeZone: timeZoneId,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now).map((part) => [part.type, part.value]));
  } catch {
    return null;
  }

  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const time = `${parts.hour}:${parts.minute}`;
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const plusDays = (value: string, days: number) => {
    const target = new Date(`${value}T00:00:00Z`);
    target.setUTCDate(target.getUTCDate() + days);
    return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, "0")}-${String(target.getUTCDate()).padStart(2, "0")}`;
  };
  const toInstant = (day: string, localTime: string) => {
    const iso = localDateTimeToIso(day, localTime, timeZoneId);
    return iso ? Date.parse(iso) : Number.NaN;
  };

  if (when === "today" || isCalendarDate(when)) {
    const day = when === "today" ? date : when;
    return { start: toInstant(day, "00:00"), end: toInstant(plusDays(day, 1), "00:00") };
  }
  if (when === "weekend") {
    const offset = weekday === 0 ? -1 : (6 - weekday + 7) % 7;
    const saturday = plusDays(date, offset);
    return { start: toInstant(saturday, "00:00"), end: toInstant(plusDays(saturday, 2), "00:00") };
  }
  if (when === "next7days") return { start: now.getTime(), end: toInstant(plusDays(date, 7), time) + now.getTime() % 60_000 };
  return null;
}
