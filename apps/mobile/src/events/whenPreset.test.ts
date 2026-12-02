import { localDateTimeToIso, localTimeZone, validateCreateEventForm } from "./createEventForm";
import {
  addMinutes,
  DURATION_PRESETS,
  newEventWhen,
  dateFromSlot,
  draftFromSchedule,
  freshStartNow,
  replaceEnd,
  replaceStart,
  selectDuration,
  selectScheduleLater,
  selectStartNow,
  slotFromDate,
  startNowSlot,
} from "./whenPreset";

test("start now plus a preset duration stays inside the existing seven-day rule", () => {
  const now = new Date("2026-11-23T10:00:00");
  const timeZoneId = localTimeZone();
  const start = startNowSlot(now);
  const end = addMinutes(start, 15);
  expect(end).not.toBeNull();
  const result = validateCreateEventForm({
    title: "Choir",
    description: "",
    startDate: start.date,
    startTime: start.time,
    endDate: end!.date,
    endTime: end!.time,
    timeZoneId,
    address: "Tallinn, Estonia",
    location: { longitude: 24.75, latitude: 59.43 },
    visibility: "public",
    approvalMode: "open",
    tags: ["Music"],
  }, now);
  expect(result.ok).toBe(true);
});

test("start now is one minute ahead and still in the future after the seconds are cleared", () => {
  expect(startNowSlot(new Date(2026, 10, 23, 10, 15, 30))).toEqual({ date: "2026-11-23", time: "10:16" });
  const now = new Date(2026, 10, 23, 23, 59, 30);
  const start = startNowSlot(now);
  expect(start).toEqual({ date: "2026-11-24", time: "00:00" });
  const iso = localDateTimeToIso(start.date, start.time, "UTC");
  expect(iso).not.toBeNull();
  expect(Date.parse(iso!)).toBeGreaterThan(now.getTime());
});

test("duration chips set the end from the start, including across midnight", () => {
  expect(addMinutes({ date: "2026-11-23", time: "23:30" }, 120)).toEqual({ date: "2026-11-24", time: "01:30" });
  expect(addMinutes({ date: "2026-11-23", time: "10:00" }, 0)).toBeNull();
  expect(addMinutes({ date: "bad", time: "10:00" }, 30)).toBeNull();

  const draft = draftFromSchedule({
    startDate: "2026-11-23",
    startTime: "10:00",
    endDate: "2026-11-23",
    endTime: "12:00",
  });
  expect(draft.choice).toBe("later");
  expect(draft.duration).toBe(120);

  const halfHour = selectDuration(draft, 30);
  expect(halfHour.duration).toBe(30);
  expect(halfHour.end).toEqual({ date: "2026-11-23", time: "10:30" });
  expect(selectDuration(draft, 45)).toBe(draft);

  const moved = replaceStart(halfHour, { date: "2026-11-24", time: "09:15" });
  expect(moved.duration).toBe(30);
  expect(moved.end).toEqual({ date: "2026-11-24", time: "09:45" });
});

test("editing the end manually deselects the duration chip", () => {
  const draft = selectDuration(draftFromSchedule({
    startDate: "2026-11-23",
    startTime: "10:00",
    endDate: "2026-11-23",
    endTime: "12:00",
  }), 60);
  expect(draft.end).toEqual({ date: "2026-11-23", time: "11:00" });

  const edited = replaceEnd(draft, { date: "2026-11-23", time: "12:00" });
  expect(edited.duration).toBeNull();
  expect(edited.end).toEqual({ date: "2026-11-23", time: "12:00" });

  const moved = replaceStart(edited, { date: "2026-11-24", time: "10:00" });
  expect(moved.start.date).toBe("2026-11-24");
  expect(moved.end).toEqual({ date: "2026-11-23", time: "12:00" });
});

test("start now refreshes the start and keeps the selected duration", () => {
  const draft = draftFromSchedule({
    startDate: "2026-11-23",
    startTime: "18:00",
    endDate: "2026-11-23",
    endTime: "20:00",
  });
  const now = new Date(2026, 10, 23, 23, 59, 30);
  const started = selectStartNow(draft, now);
  expect(started.choice).toBe("now");
  expect(started.start).toEqual({ date: "2026-11-24", time: "00:00" });
  expect(started.duration).toBe(120);
  expect(started.end).toEqual({ date: "2026-11-24", time: "02:00" });
  expect(replaceStart(started, { date: "2026-11-25", time: "09:00" })).toBe(started);

  const laterClock = new Date(2026, 10, 24, 0, 5, 10);
  const saved = freshStartNow(started, laterClock);
  expect(saved.start).toEqual({ date: "2026-11-24", time: "00:06" });
  expect(saved.end).toEqual({ date: "2026-11-24", time: "02:06" });
  const iso = localDateTimeToIso(saved.start.date, saved.start.time, "UTC");
  expect(Date.parse(iso!)).toBeGreaterThan(laterClock.getTime());

  const halfHour = selectDuration(saved, 30, new Date(2026, 10, 24, 0, 10, 0));
  expect(halfHour.choice).toBe("now");
  expect(halfHour.start).toEqual({ date: "2026-11-24", time: "00:11" });
  expect(halfHour.end).toEqual({ date: "2026-11-24", time: "00:41" });

  const scheduled = selectScheduleLater(halfHour);
  expect(scheduled.choice).toBe("later");
  expect(scheduled.start).toEqual(halfHour.start);
  expect(scheduled.end).toEqual(halfHour.end);
  expect(freshStartNow(scheduled, new Date(2026, 10, 24, 5, 0, 0))).toBe(scheduled);
});

test("start now without a duration chip keeps the custom end", () => {
  const custom = replaceEnd(draftFromSchedule({
    startDate: "2026-11-23",
    startTime: "10:00",
    endDate: "2026-11-23",
    endTime: "12:00",
  }), { date: "2026-11-23", time: "15:00" });
  const started = selectStartNow(custom, new Date(2026, 10, 23, 10, 0, 0));
  expect(started.duration).toBeNull();
  expect(started.start).toEqual({ date: "2026-11-23", time: "10:01" });
  expect(started.end).toEqual({ date: "2026-11-23", time: "15:00" });
});

test("picker values stay in yyyy-mm-dd and HH:mm", () => {
  expect(slotFromDate("date", dateFromSlot("date", "2026-11-23"))).toBe("2026-11-23");
  expect(slotFromDate("time", dateFromSlot("time", "09:05"))).toBe("09:05");
});

test("new events anchor to the next minute with two hours selected", () => {
  expect(newEventWhen(new Date(2026, 10, 23, 23, 49, 30))).toEqual({
    choice: "now",
    start: { date: "2026-11-23", time: "23:50" },
    end: { date: "2026-11-24", time: "01:50" },
    duration: 120,
  });
});

test("supports all six durations across midnight without changing a scheduled start", () => {
  const draft = draftFromSchedule({ startDate: "2026-11-23", startTime: "23:50", endDate: "2026-11-24", endTime: "01:50" });
  expect(DURATION_PRESETS).toEqual([15, 30, 60, 120, 240, 360]);
  expect(DURATION_PRESETS.map((minutes) => selectDuration(draft, minutes).end))
    .toEqual(["00:05", "00:20", "00:50", "01:50", "03:50", "05:50"].map((time) => ({ date: "2026-11-24", time })));
});
