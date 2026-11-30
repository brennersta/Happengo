import { addMinutes, formatLocalSlot, type LocalSlot } from "./whenPreset";

export type EventSchedule = {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
};

/** The upcoming half-hour boundary. An exact boundary moves forward by 30 minutes. */
export function nextHalfHour(now: Date): Date {
  const value = new Date(now);
  value.setSeconds(0, 0);
  const minutes = value.getMinutes();
  const add = minutes % 30 === 0 ? 30 : 30 - (minutes % 30);
  value.setMinutes(minutes + add);
  return value;
}

export function defaultEventSchedule(now = new Date()): EventSchedule {
  const start = formatLocalSlot(nextHalfHour(now));
  const end = addMinutes(start, 120);
  if (!end) throw new Error("A two-hour event slot could not be created.");
  return { startDate: start.date, startTime: start.time, endDate: end.date, endTime: end.time };
}

export function calendarDaysBetween(startDate: string, endDate: string): number | null {
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.round((end - start) / 86_400_000);
}

export function shiftDate(date: string, days: number): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(days)) return null;
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(Date.UTC(year!, month! - 1, day!));
  if (value.getUTCFullYear() !== year || value.getUTCMonth() !== month! - 1 || value.getUTCDate() !== day) return null;
  value.setUTCDate(value.getUTCDate() + days);
  return formatLocalSlot(new Date(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate())).date;
}

/** End date keeps its day offset from the start until the person edits the end date. */
export function followStartDate(startDate: string, dayOffset: number): string | null {
  return shiftDate(startDate, dayOffset);
}

export function formatDisplayDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function parseDisplayDate(text: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  return shiftDate(iso, 0);
}

export function scheduleSlot(date: string, time: string): LocalSlot {
  return { date, time };
}
