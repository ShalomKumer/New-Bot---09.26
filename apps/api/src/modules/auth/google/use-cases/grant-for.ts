import type { Types } from 'mongoose';
import type { Logger } from '../../../../platform/logger.js';
import type { AuditService } from '../../../audit/audit.service.js';
import { createAddPasswordGrant } from '../../add-password/grant.js';
import type { RequestMeta } from '../../auth.types.js';

export interface GrantForDependencies {
  readonly audit: AuditService;
  readonly logger: Logger;
}

/** Offers a brand-new Google account the chance to add a password; the result is the grant, or nothing. */
export type GrantFor = ReturnType<typeof createGrantFor>;

/**
 * The offer of a password is a convenience, not part of signing in: if the grant cannot be stored
 * the person is still signed in and lands on the home page, and the account page offers the same.
 */
export const createGrantFor =
  ({ audit, logger }: GrantForDependencies) =>
  async (
    user: { readonly _id: Types.ObjectId; readonly sessionVersion: number },
    meta: RequestMeta,
  ): Promise<{ addPasswordGrant?: string }> => {
    try {
      const addPasswordGrant = await createAddPasswordGrant(user);
      audit.record({
        action: 'auth.add_password_grant',
        actorUserId: user._id,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { via: 'registration' },
      });
      return { addPasswordGrant };
    } catch (error) {
      logger.error({ err: error, userId: user._id.toString() }, 'Failed to store the grant');
      return {};
    }
  };
