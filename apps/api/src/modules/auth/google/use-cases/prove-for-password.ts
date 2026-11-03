import type { AuditService } from '../../../audit/audit.service.js';
import { UserModel } from '../../../users/user.model.js';
import { createAddPasswordGrant } from '../../add-password/grant.js';
import type { RequestMeta } from '../../auth.types.js';
import { GoogleSignInError, type GoogleSignInFailure } from '../google-auth.errors.js';
import type { GoogleProfile } from '../google-client.js';

export interface ProveForPasswordDependencies {
  readonly audit: AuditService;
}

/**
 * A signed-in account without a password proves Google again, on purpose, to be allowed to add one: the Google
 * account in front of us must be the one the account was made with. Returns the grant token and starts no session.
 */
export const createProveForPassword =
  ({ audit }: ProveForPasswordDependencies) =>
  async (profile: GoogleProfile, userId: string, meta: RequestMeta): Promise<string> => {
    const refuseGrant = (reason: GoogleSignInFailure): never => {
      audit.record({
        action: 'auth.add_password_grant',
        outcome: 'failure',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason },
      });
      throw new GoogleSignInError(reason);
    };

    if (!profile.emailVerified) return refuseGrant('email_unverified');

    const user = await UserModel.findById(userId).select('+passwordHash');
    if (user === null) return refuseGrant('wrong_account');
    if (user.status !== 'active') return refuseGrant('account_suspended');
    // The Google account in front of us must be the one this account was made with (or linked to).
    if (user.googleId !== profile.subject) return refuseGrant('wrong_account');
    if (typeof user.passwordHash === 'string') return refuseGrant('password_already_set');

    const token = await createAddPasswordGrant(user);
    audit.record({
      action: 'auth.add_password_grant',
      actorUserId: user._id,
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: { via: 'google_again' },
    });
    return token;
  };
