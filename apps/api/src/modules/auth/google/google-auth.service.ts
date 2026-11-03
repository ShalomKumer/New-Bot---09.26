import type { Logger } from '../../../platform/logger.js';
import { createAuditService } from '../../audit/audit.service.js';
import type { SessionIssuer } from '../auth.types.js';
import type { GoogleAuthService } from './google-auth.types.js';
import { createGrantFor } from './use-cases/grant-for.js';
import { createProveForPassword } from './use-cases/prove-for-password.js';
import { createSignIn } from './use-cases/sign-in.js';

// What the rest of the code imports from here. The pieces live in their own files (`google-auth.errors.ts`,
// `google-auth.types.ts`, `google-display-name.ts`, `use-cases/`); this file stays the one door and builds the service
// from them.
export { GoogleSignInError, type GoogleSignInFailure } from './google-auth.errors.js';
export type { GoogleAuthService, GoogleSignInResult } from './google-auth.types.js';
export { displayNameFor } from './google-display-name.js';

/**
 * Turns a verified Google identity into one of ours (`use-cases/sign-in.ts` says how, and why the email is never the
 * identity), and proves it again for the one account that may add a password.
 */
export const createGoogleAuthService = ({
  logger,
  sessions,
}: {
  logger: Logger;
  sessions: SessionIssuer;
}): GoogleAuthService => {
  const audit = createAuditService(logger);
  const grantFor = createGrantFor({ audit, logger });
  const signIn = createSignIn({ audit, sessions, grantFor });

  return {
    signIn: (profile, meta) => signIn(profile, meta, true),
    proveForPassword: createProveForPassword({ audit }),
  };
};
