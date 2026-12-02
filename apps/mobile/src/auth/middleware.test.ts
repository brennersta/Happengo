import { createApiClient } from "@happengo/api-client";
import { bearerAuthMiddleware, unauthorizedMiddleware } from "./middleware";

test("attaches a bearer access token and omits it when signed out", async () => {
  const seen: string[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    seen.push(request.headers.get("Authorization") ?? "");
    return Response.json({ status: "ok" });
  };

  const signedIn = createApiClient({
    baseUrl: "http://localhost:5080",
    middleware: [bearerAuthMiddleware(async () => "abc")],
    fetch: fetchImpl,
  });
  const signedOut = createApiClient({
    baseUrl: "http://localhost:5080",
    middleware: [bearerAuthMiddleware(async () => null)],
    fetch: fetchImpl,
  });

  const query = { params: { query: { bbox: "24.6,59.3,24.9,59.5" } } };
  const ok = await signedIn.fetchClient.GET("/v1/events", query);
  const anonymous = await signedOut.fetchClient.GET("/v1/events", query);

  expect(ok.response.status).toBe(200);
  expect(anonymous.response.status).toBe(200);
  expect(seen).toEqual(["Bearer abc", ""]);
});

test.each([["access", true], [null, false]] as const)(
  "a 401 tells session handling whether the request carried a bearer",
  async (token, sentBearer) => {
    const onUnauthorized = jest.fn(async () => {});
    const client = createApiClient({
      baseUrl: "http://localhost:5080",
      middleware: [unauthorizedMiddleware(() => 1, onUnauthorized), bearerAuthMiddleware(async () => token)],
      fetch: async () => Response.json({}, { status: 401 }),
    });
    await client.fetchClient.GET("/v1/me");
    expect(onUnauthorized).toHaveBeenCalledWith(sentBearer);
  },
);
