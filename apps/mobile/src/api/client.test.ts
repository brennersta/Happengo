import { auth, getSessionVersion } from "@/auth/auth0";
import { signInPrompt } from "@/auth/signInPrompt";
import { isDemoBuild } from "@/mocks/config";
import { fetchClient } from "./client";

jest.mock("@/auth/auth0", () => ({
  auth: { getAccessToken: jest.fn(), signOut: jest.fn() },
  getSessionVersion: jest.fn(),
}));
jest.mock("@/mocks/config", () => ({ isDemoBuild: jest.fn(() => false) }));

let version: number;
beforeEach(() => {
  version = 0;
  signInPrompt.setOpen(false);
  jest.mocked(isDemoBuild).mockReturnValue(false);
  jest.mocked(auth.getAccessToken).mockResolvedValue("test-token");
  jest.mocked(getSessionVersion).mockImplementation(() => version);
  jest.mocked(auth.signOut).mockReset().mockImplementation(async () => { version += 1; });
});

afterEach(() => jest.restoreAllMocks());

test("an API 401 clears the session and opens sign-in while returning the API error", async () => {
  jest.spyOn(globalThis, "fetch").mockResolvedValue(new Response("Unauthorized", { status: 401 }));
  const result = await fetchClient.GET("/v1/me");
  expect(result.response.status).toBe(401);
  expect(auth.signOut).toHaveBeenCalledTimes(1);
  expect(signInPrompt.getSnapshot()).toBe(true);
});

test("a late 401 cannot clear a newer session", async () => {
  jest.spyOn(globalThis, "fetch").mockImplementation(async () => {
    version += 1;
    return new Response("Unauthorized", { status: 401 });
  });
  await fetchClient.GET("/v1/me");
  expect(auth.signOut).not.toHaveBeenCalled();
  expect(signInPrompt.getSnapshot()).toBe(false);
});

test("a demo 401 does not interrupt the demo session", async () => {
  jest.mocked(isDemoBuild).mockReturnValue(true);
  jest.spyOn(globalThis, "fetch").mockResolvedValue(new Response("Unauthorized", { status: 401 }));
  await fetchClient.GET("/v1/me");
  expect(auth.signOut).not.toHaveBeenCalled();
  expect(signInPrompt.getSnapshot()).toBe(false);
});
