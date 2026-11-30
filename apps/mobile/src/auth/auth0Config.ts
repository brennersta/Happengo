import { isDemoBuild } from "@/mocks/config";

export type Auth0Configuration = {
  issuer: string;
  clientId: string;
  scopes: string[];
  extraParams: { audience: string };
};

export function loadAuth0Configuration(env: Record<string, string | undefined> = {
  EXPO_PUBLIC_AUTH0_DOMAIN: process.env.EXPO_PUBLIC_AUTH0_DOMAIN,
  EXPO_PUBLIC_AUTH0_CLIENT_ID: process.env.EXPO_PUBLIC_AUTH0_CLIENT_ID,
  EXPO_PUBLIC_AUTH0_AUDIENCE: process.env.EXPO_PUBLIC_AUTH0_AUDIENCE,
  EXPO_PUBLIC_DEMO_MODE: process.env.EXPO_PUBLIC_DEMO_MODE,
}): Auth0Configuration | null {
  if (isDemoBuild(env)) return null;

  const domain = env.EXPO_PUBLIC_AUTH0_DOMAIN?.trim() ?? "dev-equhw2rovyslke8n.eu.auth0.com";
  const clientId = env.EXPO_PUBLIC_AUTH0_CLIENT_ID?.trim() ?? "q7bDPChLsGjzbqY36kFzGo2oBh6mRVr2";
  const audience = env.EXPO_PUBLIC_AUTH0_AUDIENCE?.trim() ?? "https://api.happengo";
  if (!clientId || !audience || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(domain)) return null;

  return {
    issuer: `https://${domain}/`,
    clientId,
    scopes: ["openid", "profile", "offline_access"],
    extraParams: { audience },
  };
}
