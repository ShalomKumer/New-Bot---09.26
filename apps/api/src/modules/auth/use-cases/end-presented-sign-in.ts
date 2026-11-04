import type { Logger } from '../../../platform/logger.js';
import type { AuditService } from '../../audit/audit.service.js';
import type { RequestMeta } from '../auth.types.js';
import { endSignInOf } from '../session/sessions.js';

export interface EndPresentedSignInDependencies {
  readonly audit: AuditService;
  readonly logger: Logger;
}

/**
 * Ends the sign-in behind the refresh cookie a browser presented when a NEW sign-in is about to replace it
 * (`SessionIssuer.endPresentedSignIn`, in `auth.types.ts`, says when it is called and why).
 */
export const createEndPresentedSignIn =
  ({ audit, logger }: EndPresentedSignInDependencies) =>
  async (refreshToken: string | undefined, meta: RequestMeta): Promise<void> => {
    let ended;
    try {
      ended = await endSignInOf(refreshToken);
    } catch (error) {
      // Housekeeping after a sign-in that already succeeded: the new cookies overwrite the old ones, so nothing on
      // the device reaches the old sign-in either way, and failing here would throw away a single-use code or a
      // challenge for nothing. The old sign-in then ends on its own limits (7 days unused, 30 at most).
      logger.error({ err: error }, 'Could not end the sign-in the browser held before this one');
      return;
    }
    if (ended === null) return;
    audit.record({
      action: 'auth.session_replaced',
      actorUserId: ended.userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  };
