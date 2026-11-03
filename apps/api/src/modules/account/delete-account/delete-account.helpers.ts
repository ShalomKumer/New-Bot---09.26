import type { Types } from 'mongoose';
import { EmailChangeUndoTokenModel } from '../email-change/email-change-undo-token.model.js';

/** The address can still be put back by its owner: see `EmailChangeUndoPendingError`. */
export const undoWindowOpen = async (userId: Types.ObjectId, now: Date): Promise<boolean> =>
  (await EmailChangeUndoTokenModel.exists({
    userId,
    usedAt: null,
    expiresAt: { $gt: now },
  })) !== null;
