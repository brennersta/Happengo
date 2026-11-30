import { loadDiscovery } from "./auth0";
import { loadAuth0Configuration } from "./auth0Config";

test("fetches Auth0 discovery with exactly one slash before the well-known path", async () => {
  const config = loadAuth0Configuration({})!;
  const fetchSpy = jest.spyOn(globalThis, "fetch").mockResolvedValue({
    headers: new Headers({ "Content-Type": "application/json" }),
    json: async () => ({ issuer: config.issuer }),
  } as Response);
  try {
    await loadDiscovery(config);
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://login.happengo.app/.well-known/openid-configuration",
      expect.anything(),
    );
    expect(config.issuer).toBe("https://login.happengo.app/");
  } finally {
    fetchSpy.mockRestore();
  }
});
