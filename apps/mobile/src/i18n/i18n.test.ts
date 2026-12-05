import { tourStepIds } from "@/tour/tourSteps";
import i18n, { htmlLanguage, resolveLocale } from "./index";
import { messageKeys } from "./catalog";
import en from "./locales/en.json";
import et from "./locales/et.json";
import ptBR from "./locales/pt-BR.json";
import ru from "./locales/ru.json";

test("html lang uses the app locale, with the browser language as the fallback", () => {
  expect(htmlLanguage("pt-BR")).toBe("pt-BR");
  expect(htmlLanguage("pt_BR")).toBe("pt-BR");
  expect(htmlLanguage("en-US")).toBe("en");
  expect(htmlLanguage("fr-FR")).toBe("en");
  expect(htmlLanguage(undefined)).toBe("en");
});

test("device locale maps to en or pt-BR, otherwise English", () => {
  expect(resolveLocale("pt-BR")).toBe("pt-BR");
  expect(resolveLocale("pt_BR")).toBe("pt-BR");
  expect(resolveLocale("pt-br")).toBe("pt-BR");
  expect(resolveLocale("en-US")).toBe("en");
  expect(resolveLocale("en")).toBe("en");
  expect(resolveLocale("pt")).toBe("en");
  expect(resolveLocale("fr-FR")).toBe("en");
  expect(resolveLocale(undefined)).toBe("en");
});

test("EN and pt-BR catalogs have the same keys", () => {
  expect(messageKeys(ptBR).sort()).toEqual(messageKeys(en).sort());
});

test("tab labels and empty states are translated", async () => {
  await i18n.changeLanguage("en");
  expect(i18n.t("tabs.discover")).toBe("Discover");
  expect(i18n.t("tabs.myEvents")).toBe("My Events");
  expect(i18n.t("tabs.friends")).toBe("Friends");
  expect(i18n.t("tabs.profile")).toBe("Profile");
  expect(i18n.t("myEvents.empty")).toBe("Events you attend or create will appear here.");
  expect(i18n.t("friends.empty")).toBe(
    "Invite friends to create private events and share photos.",
  );

  await i18n.changeLanguage("pt-BR");
  expect(i18n.language).toBe("pt-BR");
  expect(resolveLocale(i18n.resolvedLanguage ?? i18n.language)).toBe("pt-BR");
  expect(i18n.t("tabs.discover")).toBe("Descobrir");
  expect(i18n.t("tabs.myEvents")).toBe("Meus Eventos");
  expect(i18n.t("tabs.friends")).toBe("Amigos");
  expect(i18n.t("tabs.profile")).toBe("Perfil");
  expect(i18n.t("dates.today")).toBe("Hoje");
});

test("ICU plurals are available for later copy", async () => {
  await i18n.changeLanguage("en");
  expect(i18n.t("discover.countPill", { count: 1 })).toBe("1 event");
  expect(i18n.t("discover.countPill", { count: 2 })).toBe("2 events");
});

test("the phone search count sits beside the compact placeholder", async () => {
  await i18n.changeLanguage("pt-BR");
  expect(i18n.t("discover.searchCompact")).toBe("Buscar local…");
  expect(i18n.t("discover.searchCount", { count: 9 })).toBe("· 9 eventos");
  expect(i18n.t("discover.searchCount", { count: 1 })).toBe("· 1 evento");
  await i18n.changeLanguage("en");
  expect(i18n.t("discover.searchCompact")).toBe("Search place…");
  expect(i18n.t("discover.searchCount", { count: 9 })).toBe("· 9 events");
  expect(i18n.t("discover.searchCount", { count: 1 })).toBe("· 1 event");
});

test("the rewritten tour keeps the existing navigation labels", async () => {
  await i18n.changeLanguage("pt-BR");
  expect(i18n.t("tour.welcome")).toBe("Este mapa mostra os eventos e experiências que acontecem perto de você.");
  expect(i18n.t("tour.next")).toBe("Próximo");
  expect(i18n.t("tour.back")).toBe("Voltar");
  expect(i18n.t("tour.skip")).toBe("Pular tour");
  expect(i18n.t("tour.replay")).toBe("Ver tour de novo");
  expect(i18n.t("tour.progress", { current: 1, total: 9 })).toBe("Passo 1 de 9");
  expect(i18n.t("tour.welcomeTitle")).toBe("Tudo começa por aqui!");
  expect(i18n.t("tour.gestureTitle")).toBe("Descubra tudo ao seu redor!");
  expect(i18n.t("tour.gesture")).toBe("Mova o mapa com um dedo e use dois dedos para aproximar ou afastar e explorar cada detalhe.");
  expect(i18n.t("tour.gesturePointer")).toBe("Clique e arraste para mover o mapa. Use a roda do mouse ou os botões de zoom para aproximar ou afastar a visualização.");
  expect(i18n.t("tour.pins")).toMatch(/marcador/i);
  expect(i18n.t("tour.create")).toMatch(/criar/i);

  await i18n.changeLanguage("en");
  expect(i18n.t("tour.welcome")).toBe("This map shows events and experiences happening near you.");
  expect(i18n.t("tour.next")).toBe("Next");
  expect(i18n.t("tour.back")).toBe("Back");
  expect(i18n.t("tour.skip")).toBe("Skip tour");
  expect(i18n.t("tour.replay")).toBe("Replay tour");
  expect(i18n.t("tour.progress", { current: 4, total: 9 })).toBe("Step 4 of 9");
  expect(i18n.t("tour.filters")).toMatch(/filter/i);
});

test("Discover event count uses localized ICU plurals", async () => {
  await i18n.changeLanguage("en");
  expect(i18n.t("discover.eventCount", { count: 1 })).toBe("1 event in this area");
  expect(i18n.t("discover.eventCount", { count: 2 })).toBe("2 events in this area");
  await i18n.changeLanguage("pt-BR");
  expect(i18n.t("discover.eventCount", { count: 1 })).toBe("1 evento nesta área");
  expect(i18n.t("discover.eventCount", { count: 2 })).toBe("2 eventos nesta área");
});

test.each(["et", "et-EE", "et_EE"])("supports Estonian device tag %s", (tag) => {
  expect(resolveLocale(tag)).toBe("et");
  expect(htmlLanguage(tag)).toBe("et");
});

test("Estonian catalog matches the other catalogs and uses Estonian copy", () => {
  expect(messageKeys(et).sort()).toEqual(messageKeys(en).sort());
  expect(et.tabs.discover).toBe("Avasta");
  expect(et.tags.Sports).toBe("Sport");
  expect(et.tour.skip).toBe("Jäta tuur vahele");
  expect(et.contact.link).toBe("Kontakt");
  expect(et.verificationRequests.request).toBe("Taotle kinnitamist");
});

test("the welcome copy is separate from the existing tour", () => {
  expect(ptBR.tour.introTitle).toBe("Sempre tem algo acontecendo!");
  expect(ptBR.tour.introBody).toBe("Descubra eventos, experiências e lugares incríveis pertinho de você.");
  expect(ptBR.tour.start).toBe("Vamos descobrir");
  expect(ptBR.tour.introHint).toBe("Conheça o Happengo em poucos passos.");
  expect(ptBR.tour.introPhotoAlt).toBe("Pessoas em um evento ao ar livre.");
  expect(ptBR.tour.skipIntro).toBe("Pular");
  for (const key of ["introTitle", "introBody", "start", "introHint", "introPhotoAlt", "skipIntro"] as const) {
    expect(en.tour[key]).toBeTruthy();
    expect(et.tour[key]).toBeTruthy();
    expect(en.tour[key]).not.toBe(ptBR.tour[key]);
    expect(et.tour[key]).not.toBe(ptBR.tour[key]);
  }
});

test("the 9 tour steps have localized titles, bodies and existing pointer variants", () => {
  const keys = [...tourStepIds.flatMap((id) => [id, `${id}Title`]),
    "gesturePointer", "pinsPointer", "previewPointer", "createPointer"];
  for (const key of keys) {
    const pt = (ptBR.tour as Record<string, string>)[key];
    expect(pt?.trim()).toBeTruthy();
    for (const locale of [en, et]) {
      const copy = (locale.tour as Record<string, string>)[key];
      expect(copy?.trim()).toBeTruthy();
      expect(copy).not.toBe(pt);
    }
  }
});

test("personal event examples and invitation use the agreed Brazilian Portuguese copy", () => {
  expect(ptBR.createEvent.titleExample).toBe("Ex.: {example}");
  expect(ptBR.createEvent.titleExamples).toEqual({
    pickupFootball: "Futebol no campinho às 18h", guitarCircle: "Roda de violão na praça",
    garageSale: "Bazar de garagem no sábado", happyHour: "Happy hour com a galera, chega mais",
  });
  expect(ptBR.discover.emptyTitle).toBe("Ainda não há eventos por aqui");
  expect(ptBR.discover.emptyInvite).toBe("Que tal marcar um churrasco ou um jogo de futebol com a galera?");
  expect(ptBR.tour.create).toBe("Tem um programa para compartilhar? Toque em Criar e descubra como publicar um evento em poucos passos. Pode ser uma partida de futebol, uma roda de violão, um bazar ou até um happy hour com a galera!");
  for (const locale of [en, et]) {
    expect(locale.createEvent.titleExamples.pickupFootball).not.toBe(ptBR.createEvent.titleExamples.pickupFootball);
    expect(locale.discover.emptyInvite).not.toBe(ptBR.discover.emptyInvite);
  }
});

test("Russian matches the full catalog, resolves device tags and inflects event counts", async () => {
  expect(resolveLocale("ru_RU")).toBe("ru");
  expect(htmlLanguage("ru-RU")).toBe("ru");
  expect(messageKeys(ru).sort()).toEqual(messageKeys(en).sort());
  await i18n.changeLanguage("ru");
  try {
    expect(i18n.t("tabs.discover")).toBe("Обзор");
    expect(i18n.t("profile.languages.ru")).toBe("Русский");
    expect(i18n.t("discover.countPill", { count: 1 })).toBe("1 событие");
    expect(i18n.t("discover.countPill", { count: 2 })).toBe("2 события");
    expect(i18n.t("discover.countPill", { count: 5 })).toBe("5 событий");
  } finally {
    await i18n.changeLanguage("en");
  }
});
