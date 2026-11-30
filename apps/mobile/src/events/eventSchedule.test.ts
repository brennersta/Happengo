import { localDateTimeToIso, validateCreateEventForm, type CreateEventFormValues } from "./createEventForm";
import { calendarDaysBetween, defaultEventSchedule, followStartDate, formatDisplayDate, nextHalfHour, parseDisplayDate } from "./eventSchedule";

test("the next half hour rounds forward, including an exact boundary", () => {
  expect(nextHalfHour(new Date(2026, 10, 17, 10, 10))).toEqual(new Date(2026, 10, 17, 10, 30));
  expect(nextHalfHour(new Date(2026, 10, 17, 10, 0))).toEqual(new Date(2026, 10, 17, 10, 30));
  expect(nextHalfHour(new Date(2026, 10, 17, 10, 30))).toEqual(new Date(2026, 10, 17, 11, 0));
  expect(nextHalfHour(new Date(2026, 10, 17, 23, 50))).toEqual(new Date(2026, 10, 18, 0, 0));
});

test("a new event starts at the next half hour and ends two hours later", () => {
  const schedule = defaultEventSchedule(new Date(2026, 10, 17, 23, 10));
  expect(schedule).toEqual({
    startDate: "2026-11-17",
    startTime: "23:30",
    endDate: "2026-11-18",
    endTime: "01:30",
  });
  expect(calendarDaysBetween(schedule.startDate, schedule.endDate)).toBe(1);
});

test("the end date follows the start date until it is edited", () => {
  expect(followStartDate("2026-11-20", 1)).toBe("2026-11-21");
  expect(followStartDate("2026-12-31", 1)).toBe("2027-01-01");
  expect(formatDisplayDate("2026-11-17")).toBe("17/11/2026");
  expect(parseDisplayDate("17/11/2026")).toBe("2026-11-17");
  expect(parseDisplayDate("31/02/2026")).toBeNull();
});

test("displayed dates combine into the same API instants and reject an end before the start", () => {
  const startDate = parseDisplayDate("17/11/2026");
  const endDate = parseDisplayDate("17/11/2026");
  expect(startDate).toBe("2026-11-17");
  expect(localDateTimeToIso(startDate!, "13:00", "Europe/Tallinn")).toBe("2026-11-17T11:00:00.000Z");
  const values: CreateEventFormValues = {
    title: "Dinner",
    description: "",
    startDate: startDate!,
    startTime: "13:00",
    endDate: endDate!,
    endTime: "12:00",
    timeZoneId: "Europe/Tallinn",
    address: "Tallinn",
    location: { longitude: 24.75, latitude: 59.43 },
    visibility: "public",
    approvalMode: "open",
    tags: ["Food"],
  };
  expect(validateCreateEventForm(values, new Date("2026-11-17T08:00:00.000Z"))).toEqual({ ok: false, error: "end" });
});
