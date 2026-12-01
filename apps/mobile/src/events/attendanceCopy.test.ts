import i18n from "@/i18n";
import { attendanceCountsMessage, attendanceView, friendsGoingMessage } from "./attendanceCopy";

const anaAndTwo = { count: 3, names: ["Ana", "Bruno", "Camila"] };

test("attendee plurals use pessoas for 0 and 2+, and pessoa for 1", async () => {
  await i18n.changeLanguage("pt-BR");
  expect(i18n.t("eventDetail.attendingCount", { count: 0 })).toBe("0 pessoas participando");
  expect(i18n.t("eventDetail.attendingCount", { count: 1 })).toBe("1 pessoa participando");
  expect(i18n.t("eventDetail.attendingCount", { count: 2 })).toBe("2 pessoas participando");

  await i18n.changeLanguage("en");
  expect(i18n.t("eventDetail.attendingCount", { count: 0 })).toBe("0 people attending");
  expect(i18n.t("eventDetail.attendingCount", { count: 1 })).toBe("1 person attending");
  expect(i18n.t("eventDetail.attendingCount", { count: 2 })).toBe("2 people attending");
});

test("the friends line and the attendee count come from the same snapshot", async () => {
  const view = attendanceView({ attendingCount: 0, friendsGoing: anaAndTwo });
  expect(view.attendingCount).toBe(3);
  expect(view.friendsGoing).toEqual(anaAndTwo);

  await i18n.changeLanguage("pt-BR");
  expect(i18n.t("eventDetail.attendingCount", { count: view.attendingCount })).toBe("3 pessoas participando");
  expect(friendsGoingMessage((key, options) => i18n.t(key, options), view.friendsGoing)).toBe("Ana e mais 2 amigos vão participar");

  await i18n.changeLanguage("en");
  expect(i18n.t("eventDetail.attendingCount", { count: view.attendingCount })).toBe("3 people attending");
  expect(friendsGoingMessage((key, options) => i18n.t(key, options), view.friendsGoing)).toBe("Ana and 2 friends are going");
});

test("a larger attendee total stays larger than the friends who are named", () => {
  expect(attendanceView({ attendingCount: 8, friendsGoing: anaAndTwo })).toEqual({
    attendingCount: 8,
    friendsGoing: anaAndTwo,
  });
  expect(attendanceView({ attendingCount: 0, friendsGoing: null })).toEqual({
    attendingCount: 0,
    friendsGoing: null,
  });
});

test.each([
  ["en", "0 people attending · 1 person interested", "1 person attending · 2 people interested"],
  ["pt-BR", "0 pessoas participando · 1 pessoa interessada", "1 pessoa participando · 2 pessoas interessadas"],
])("combines counts with independent plurals in %s", async (locale, zero, several) => {
  await i18n.changeLanguage(locale);
  const translate = (key: string, options: { count: number }) => i18n.t(key, options);
  expect(attendanceCountsMessage(translate, { attendingCount: 0, interestedCount: 1 })).toBe(zero);
  expect(attendanceCountsMessage(translate, { attendingCount: 1, interestedCount: 2 })).toBe(several);
});
