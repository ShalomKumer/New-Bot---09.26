import type { AuditService } from '../../audit/audit.service.js';
import type { RequestMeta } from '../auth.types.js';
import { endSignInOf } from '../session/sessions.js';

export interface LogoutDependencies {
  readonly audit: AuditService;
}

/** Signs out: ends the whole sign-in behind the presented refresh token, and records it once. */
export const createLogout =
  ({ audit }: LogoutDependencies) =>
  async (refreshToken: string | undefined, meta: RequestMeta): Promise<void> => {
    // The token may already be rotated away: another tab refreshed a moment before this request, and its
    // answer (the new cookies) can reach the browser AFTER this one's (the cleared cookies). So the sign-out
    // ends the whole sign-in - every row of the family, whichever of its tokens was presented - and not only
    // the row of that token, or the browser would be left holding a session this request meant to end.
    // A family is one browser's sign-in; the other devices of the account are other families.
    const ended = await endSignInOf(refreshToken);

    // Recorded once: signing out twice (two tabs) is not two events.
    if (ended !== null) {
      audit.record({
        action: 'auth.logout',
        actorUserId: ended.userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    }
  };
