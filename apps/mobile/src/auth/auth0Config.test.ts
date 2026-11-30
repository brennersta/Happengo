import { loadAuth0Configuration } from "./auth0Config";

const env = {
  EXPO_PUBLIC_AUTH0_DOMAIN: "tenant.eu.auth0.com",
  EXPO_PUBLIC_AUTH0_CLIENT_ID: "public-client",
  EXPO_PUBLIC_AUTH0_AUDIENCE: "https://api.happengo",
  EXPO_PUBLIC_DEMO_MODE: undefined,
};

it("requests an API access token from Auth0", () => {
  expect(loadAuth0Configuration(env)).toMatchObject({
    issuer: "https://tenant.eu.auth0.com/",
    clientId: "public-client",
    extraParams: { audience: "https://api.happengo" },
  });
});

it("disables sign-in in demo builds even with Auth0 configured", () => {
  expect(loadAuth0Configuration({ ...env, EXPO_PUBLIC_DEMO_MODE: "true" })).toBeNull();
});

it("rejects a domain containing a scheme or path", () => {
  expect(loadAuth0Configuration({ ...env, EXPO_PUBLIC_AUTH0_DOMAIN: "https://tenant.eu.auth0.com/path" })).toBeNull();
});
