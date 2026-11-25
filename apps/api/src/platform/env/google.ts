import type { Env } from './schema.js';

export interface GoogleOAuthConfig {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly redirectUri: string;
}

/** The Google provider settings, or null when sign-in with Google is not configured. */
export const googleOAuthConfig = (env: Env): GoogleOAuthConfig | null => {
  if (
    env.GOOGLE_CLIENT_ID === undefined ||
    env.GOOGLE_CLIENT_SECRET === undefined ||
    env.GOOGLE_REDIRECT_URI === undefined
  ) {
    return null;
  }
  return {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri: env.GOOGLE_REDIRECT_URI,
  };
};
