import { loadDiscovery } from "./auth0";
import { loadAuth0Configuration } from "./auth0Config";

test("fetches Auth0 discovery with exactly one slash before the well-known path", async () => {
  const config = loadAuth0Configuration({ EXPO_PUBLIC_AUTH0_DOMAIN: "tenant.eu.auth0.com" })!;
  const fetchSpy = jest.spyOn(globalThis, "fetch").mockResolvedValue({
    headers: new Headers({ "Content-Type": "application/json" }),
    json: async () => ({ issuer: config.issuer }),
  } as Response);
  try {
    await loadDiscovery(config);
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://tenant.eu.auth0.com/.well-known/openid-configuration",
      expect.anything(),
    );
    expect(config.issuer).toBe("https://tenant.eu.auth0.com/");
  } finally {
    fetchSpy.mockRestore();
  }
});
