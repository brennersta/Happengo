import { problemCode, problemMessageKey } from "./problemCopy";

test.each([
  ["account_suspended", "suspension.writeError"], ["own_content", "reports.ownContent"],
  ["report_rate_limited", "reports.rateLimited"], ["photo_limit", "photos.full"], ["invalid_photo", "photos.invalid"],
])("localizes problem code %s", (code, key) => {
  expect(problemMessageKey(problemCode({ code }, "unknown"), "generic")).toBe(key);
});

test("falls back when the API did not include a recognized code", () => {
  expect(problemMessageKey(problemCode({ status: 503 }, "unknown"), "generic")).toBe("generic");
});
