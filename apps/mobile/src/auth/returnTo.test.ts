import { validReturnTo } from "./returnTo";

test.each(["/", "/friends", "/events/123?source=profile"])("accepts the local path %s", (path) => {
  expect(validReturnTo(path)).toBe(true);
});

test.each([undefined, ["/friends"], "//example.com", "/\\example.com", "/\texample.com", "https://example.com"])(
  "rejects the return target %p",
  (path) => expect(validReturnTo(path)).toBe(false),
);
