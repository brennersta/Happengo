import { requestState, validRequest } from "./VerificationRequests";

test("shows the form only for eligible requesters", () => {
  const request = { id: "request", type: "business", label: "Cafe", message: "Our cafe",
    createdAt: "2026-12-01T10:00:00Z", status: "pending", decidedAt: null, decisionReason: null } as const;
  const decidedAt = "2026-12-02T10:00:00Z";
  const rejected = { ...request, status: "rejected", decidedAt } as const;
  const deadline = Date.parse("2026-12-04T10:00:00Z");
  expect(requestState(undefined, false, false, deadline)).toBe("ready");
  expect(requestState(request, false, false, deadline)).toBe("pending");
  expect(requestState(rejected, false, false, deadline - 1)).toBe("cooldown");
  expect(requestState(rejected, false, false, deadline)).toBe("ready");
  expect(requestState({ ...request, status: "approved" }, true, false, deadline)).toBe("hidden");
  expect(requestState(undefined, false, true, deadline)).toBe("hidden");
});

test("validates the label and requires an HTTPS proof link", () => {
  const form = { type: "organization", label: "Local Choir", proofUrl: "https://example.org/about", message: "Our choir\nFounded in 2010" };
  expect(validRequest(form)).toBe(true);
  expect(validRequest({ ...form, proofUrl: "http://example.org" })).toBe(false);
  expect(validRequest({ ...form, label: "example.org" })).toBe(false);
});
