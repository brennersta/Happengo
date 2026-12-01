import { rememberReturnTo, takeReturnTo, validReturnTo } from "./returnTo";

test.each(["/", "/friends", "/events/123?source=profile", "/events/123?shareToken=demo-token"])("accepts the local path %s", (path) => {
  expect(validReturnTo(path)).toBe(true);
});

test.each([undefined, ["/friends"], "/%2fexample.com", "/x/..//example.com", "//example.com", "/\\example.com", "/\texample.com", "https://example.com"])(
  "rejects the return target %p",
  (path) => expect(validReturnTo(path)).toBe(false),
);

test("consumes the saved unlisted event path and rejects a tampered redirect", () => {
  const entries = new Map<string, string>();
  const storage = {
    setItem: (key: string, value: string) => entries.set(key, value),
    getItem: (key: string) => entries.get(key),
    removeItem: (key: string) => entries.delete(key),
  } as unknown as Storage;
  const path = "/events/123?shareToken=demo-token";
  rememberReturnTo(storage, path);
  expect(takeReturnTo(storage)).toBe(path);
  expect(takeReturnTo(storage)).toBeUndefined();
  jest.spyOn(storage, "getItem").mockReturnValue("//example.com");
  expect(takeReturnTo(storage)).toBeUndefined();
});
