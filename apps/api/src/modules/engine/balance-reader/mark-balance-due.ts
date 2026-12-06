import type { Types } from 'mongoose';
import { ConnectionModel } from '../../../platform/db/models.js';
import type { Logger } from '../../../platform/logger.js';

/**
 * Says that a bot's balance changed and should be read now: an order of the bot ended, so the amount in its sub-account is not what it was. It
 * only moves the bot's due time to now - the reader does the rest - and it also moves a lease the reader holds, which is how a reading that is on
 * its way learns it may already be stale. Never throws: it runs where an order's ending has already been written, and a failure here must not be
 * the order's. The ending of a FILLED order does the same inside the write that stamps `lastTradeAt` (`settle-placed.ts`).
 */
export const markBalanceDue = async ({
  connectionId,
  now,
  logger,
}: {
  connectionId: Types.ObjectId;
  now: Date;
  logger: Logger;
}): Promise<void> => {
  try {
    await ConnectionModel.updateOne(
      { _id: connectionId },
      { $set: { 'account.balanceDueAt': now } },
    );
  } catch (error) {
    logger.warn(
      {
        connectionId: connectionId.toString(),
        error: error instanceof Error ? error.name : 'unknown',
      },
      'A balance reading could not be asked for after an order',
    );
  }
};
