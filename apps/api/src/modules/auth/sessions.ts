import type { Types } from 'mongoose';
import { RefreshSessionModel } from './refresh-session.model.js';

/**
 * Ends every refresh session of the account that is still live. A password reset and a password
 * change both do it (beside moving `sessionVersion`, which is what kills the access tokens already
 * out); when a new session is wanted it is issued AFTER this, never before, or it would be swept too.
 */
export const revokeAllSessions = async (
  userId: Types.ObjectId | string,
  now: Date = new Date(),
): Promise<void> => {
  await RefreshSessionModel.updateMany(
    { userId, revokedAt: { $exists: false } },
    { $set: { revokedAt: now } },
  );
};
