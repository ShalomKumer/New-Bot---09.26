import { ConnectionModel, ProposalModel } from '../../../platform/db/models.js';
import { writeOrderOfApproval } from '../../orders/order-from-proposal.js';
import { PROPOSALS_PER_TICK } from '../engine.constants.js';

/**
 * Finishes the approvals whose order was never written: the person's decision is durable the moment the proposal is `approved`, and the order
 * follows it - in the request that approved it, or here, if that request died or could not write it. The write is an upsert on the unique
 * (signal, bot) index, so running it for an order that already exists writes nothing twice.
 *
 * A proposal of a bot that is gone was erased with the bot, so there is nothing to finish for it: the order's own execution checks the bot
 * and the account again under the lock, so an order made for a bot that was paused or moved in the meantime ends `skipped` with its reason.
 */
export const finishApprovals = async ({ now }: { now: () => Date }): Promise<number> => {
  const unfinished = await ProposalModel.find({
    state: 'approved',
    orderWrittenAt: { $exists: false },
    decidedAt: { $exists: true },
  })
    .sort({ decidedAt: 1 })
    .limit(PROPOSALS_PER_TICK)
    .lean();

  for (const proposal of unfinished) {
    const { decidedAt } = proposal;
    if (decidedAt === undefined || decidedAt === null) continue;
    // The bot was deleted since the approval: nothing is written for a bot that is not there.
    if ((await ConnectionModel.exists({ _id: proposal.connectionId })) === null) continue;
    await writeOrderOfApproval({ ...proposal, decidedAt }, now());
  }
  return unfinished.length;
};
