/** Tokens for OIDC with PKCE. See ADR 0005 for platform storage. */
export type AuthTokens = {
  accessToken: string;
  idToken?: string;
  refreshToken: string | null;
  expiresAtEpochMs: number;
};

export interface AuthClient {
  getAccessToken(): Promise<string | null>;
  establishSession(tokens: AuthTokens): Promise<void>;
  signOut(): Promise<void>;
}
