import { eventShareUrl } from "./eventShareUrl";

test.each(["public", "friends_only"] as const)("shares a plain %s link on the production origin", (visibility) => {
  expect(eventShareUrl({ id: "event", visibility, token: "ignored" })).toBe("https://happengo.app/events/event");
});

test("adds the token for unlisted links and requires one", () => {
  expect(eventShareUrl({ id: "event", visibility: "unlisted", token: "example_-token" }))
    .toBe("https://happengo.app/events/event?shareToken=example_-token");
  expect(() => eventShareUrl({ id: "event", visibility: "unlisted" })).toThrow();
});

test("prefers EXPO_PUBLIC_WEB_URL, with the web origin and base path as a fallback", () => {
  const local = { id: "event", visibility: "public", webOrigin: "http://localhost:8081", basePath: "/demo/" } as const;
  expect(eventShareUrl(local)).toBe("http://localhost:8081/demo/events/event");
  expect(eventShareUrl({ ...local, override: " https://preview.happengo.app/ " }))
    .toBe("https://preview.happengo.app/events/event");
});
