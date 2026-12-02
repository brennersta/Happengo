export const DURATION_PRESETS = [15, 30, 60, 120, 240, 360] as const;

export type DurationPreset = (typeof DURATION_PRESETS)[number];

export type LocalSlot = { date: string; time: string };

export type WhenChoice = "now" | "later";

export type WhenDraft = {
  choice: WhenChoice;
  start: LocalSlot;
  end: LocalSlot;
  /** Set while a duration chip matches the start and end. Cleared by a manual end edit. */
  duration: DurationPreset | null;
};

export function formatLocalSlot(value: Date): LocalSlot {
  const date = `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  const time = `${pad(value.getHours())}:${pad(value.getMinutes())}`;
  return { date, time };
}

/** One minute ahead, so "start now" still satisfies the future-start rule. */
export function startNowSlot(now = new Date()): LocalSlot {
  const value = new Date(now.getTime() + 60_000);
  value.setSeconds(0, 0);
  return formatLocalSlot(value);
}

export function addMinutes(slot: LocalSlot, minutes: number): LocalSlot | null {
  const start = parseLocal(slot);
  if (!start || !Number.isInteger(minutes) || minutes <= 0) return null;
  return formatLocalSlot(new Date(start.getTime() + minutes * 60_000));
}

export function isDurationPreset(minutes: number): minutes is DurationPreset {
  return (DURATION_PRESETS as readonly number[]).includes(minutes);
}

export function matchingDuration(start: LocalSlot, end: LocalSlot): DurationPreset | null {
  for (const minutes of DURATION_PRESETS) {
    const next = addMinutes(start, minutes);
    if (next && next.date === end.date && next.time === end.time) return minutes;
  }
  return null;
}

export function draftFromSchedule(schedule: {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
}, choice: WhenChoice = "later"): WhenDraft {
  const start = { date: schedule.startDate, time: schedule.startTime };
  const end = { date: schedule.endDate, time: schedule.endTime };
  return { choice, start, end, duration: matchingDuration(start, end) };
}

/** Start is "now". A selected duration keeps the same length from that start. */
export function selectStartNow(draft: WhenDraft, now = new Date()): WhenDraft {
  const start = startNowSlot(now);
  if (draft.duration == null) return { ...draft, choice: "now", start };
  return { ...draft, choice: "now", start, end: addMinutes(start, draft.duration) ?? draft.end };
}

export function newEventWhen(now = new Date()): WhenDraft {
  const start = startNowSlot(now);
  return { choice: "now", start, end: addMinutes(start, 120)!, duration: 120 };
}

export function selectScheduleLater(draft: WhenDraft): WhenDraft {
  return { ...draft, choice: "later" };
}

/** Picking a chip sets the end to the start plus that duration. */
export function selectDuration(draft: WhenDraft, minutes: number, now = new Date()): WhenDraft {
  if (!isDurationPreset(minutes)) return draft;
  const start = draft.choice === "now" ? startNowSlot(now) : draft.start;
  const end = addMinutes(start, minutes);
  if (!end) return draft;
  return { ...draft, start, end, duration: minutes };
}

/** Moving the start keeps a selected duration. A custom end stays put. */
export function replaceStart(draft: WhenDraft, start: LocalSlot): WhenDraft {
  if (draft.choice === "now") return draft;
  if (draft.duration == null) return { ...draft, start };
  const end = addMinutes(start, draft.duration);
  if (!end) return { ...draft, start };
  return { ...draft, start, end };
}

/** A manual end edit always clears the duration chip. */
export function replaceEnd(draft: WhenDraft, end: LocalSlot): WhenDraft {
  return { ...draft, end, duration: null };
}

/** Re-anchor start-now to the current minute before validation or save. */
export function freshStartNow(draft: WhenDraft, now = new Date()): WhenDraft {
  if (draft.choice !== "now") return draft;
  return selectStartNow(draft, now);
}

export function dateFromSlot(mode: "date" | "time", value: string): Date {
  if (mode === "date" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year!, (month ?? 1) - 1, day ?? 1, 12, 0, 0, 0);
  }
  if (mode === "time" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    const [hour, minute] = value.split(":").map(Number);
    const date = new Date();
    date.setHours(hour ?? 0, minute ?? 0, 0, 0);
    return date;
  }
  return new Date();
}

/** Date values stay `yyyy-mm-dd`. Time values stay `HH:mm`. */
export function slotFromDate(mode: "date" | "time", value: Date): string {
  const slot = formatLocalSlot(value);
  return mode === "date" ? slot.date : slot.time;
}

function parseLocal(slot: LocalSlot): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(slot.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.time)) return null;
  const [year, month, day] = slot.date.split("-").map(Number);
  const [hour, minute] = slot.time.split(":").map(Number);
  const value = new Date(year!, month! - 1, day!, hour!, minute!, 0, 0);
  if (value.getFullYear() !== year || value.getMonth() !== month! - 1 || value.getDate() !== day) return null;
  return value;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}
