import type { Types } from 'mongoose';
import { EmailChangeTokenModel } from './email-change-token.model.js';

/**
 * The address a live link of this account was sent to, or `null`: the one the page shows as "waiting
 * for you to confirm". A link counts only while it can still be used - unspent, unexpired, and asked
 * for under the account's present address and session version.
 */
export const pendingEmailOf = async (user: {
  readonly _id: Types.ObjectId;
  readonly email: string;
  readonly sessionVersion: number;
}): Promise<string | null> => {
  const stored = await EmailChangeTokenModel.findOne({
    userId: user._id,
    usedAt: null,
    expiresAt: { $gt: new Date() },
    fromEmail: user.email,
    sessionVersion: user.sessionVersion,
  })
    .sort({ createdAt: -1 })
    .select('newEmail')
    .lean();
  return stored === null ? null : stored.newEmail;
};
