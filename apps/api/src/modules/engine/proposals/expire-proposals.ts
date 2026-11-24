import { ProposalModel } from '../../../platform/db/models.js';

/**
 * A waiting proposal whose cap has passed becomes `expired`, and nothing is sent. One guarded update: it moves only rows that are still
 * `waiting`, so an approval that lands at the same moment wins or loses cleanly, and the cap is the proposal's own `expiresAt` (written when
 * it was made), never today's constant.
 */
export const expireProposals = async ({ now }: { now: () => Date }): Promise<number> => {
  const at = now();
  const result = await ProposalModel.updateMany(
    { state: 'waiting', expiresAt: { $lte: at } },
    { $set: { state: 'expired', decidedAt: at } },
  );
  return result.modifiedCount;
};
