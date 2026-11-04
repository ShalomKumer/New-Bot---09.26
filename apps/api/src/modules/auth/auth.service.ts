import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import { createAuditService } from '../audit/audit.service.js';
import { createLegalService } from '../legal/legal.service.js';
import type { AuthService } from './auth.types.js';
import { createAccessTokenSigner } from './session/tokens.js';
import { createEndPresentedSignIn } from './use-cases/end-presented-sign-in.js';
import { createSessionIssuing } from './use-cases/issue-session.js';
import { createLogin } from './use-cases/login.js';
import { createLogout } from './use-cases/logout.js';
import { createRefresh } from './use-cases/refresh.js';
import { createRegister } from './use-cases/register.js';

// What the rest of the code imports from here. The pieces live in their own files (`auth.errors.ts`, `auth.types.ts`,
// `public-user.ts`, `use-cases/`); this file stays the one door and builds the service from them.
export { LOCKOUT_MINUTES, MAX_FAILED_LOGINS } from './password/lockout.js';
export {
  AccountLockedError,
  AccountSuspendedError,
  InvalidCredentialsError,
  RefreshTokenReusedError,
} from './auth.errors.js';
export type {
  AuthResult,
  AuthService,
  PublicUser,
  RequestMeta,
  SessionIssuer,
  SignInOutcome,
  UserLike,
} from './auth.types.js';
export { toPublicUser } from './public-user.js';

/** Builds the sign-in service from its use cases, each given the few things it needs (audit, consent, the signer). */
export const createAuthService = ({ env, logger }: { env: Env; logger: Logger }): AuthService => {
  const signer = createAccessTokenSigner(env.JWT_SECRET);
  const audit = createAuditService(logger);
  const legal = createLegalService({ logger });
  const { issueTokens, issueSession, startSignIn } = createSessionIssuing({ signer });

  return {
    issueSession,
    startSignIn,
    endPresentedSignIn: createEndPresentedSignIn({ audit, logger }),
    register: createRegister({ audit, legal, issueSession }),
    login: createLogin({ audit, startSignIn }),
    refresh: createRefresh({ audit, issueTokens }),
    logout: createLogout({ audit }),
  };
};
