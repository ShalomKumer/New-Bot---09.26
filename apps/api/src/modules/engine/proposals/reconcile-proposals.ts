import { botAcceptsSignals } from '@app/shared';
import {
  BotModel,
  ConnectionModel,
  ProposalModel,
  UserModel,
} from '../../../platform/db/models.js';
import { PROPOSALS_PER_TICK } from '../engine.constants.js';

/**
 * Closes the waiting proposals that can no longer be traded: the one place that knows every row of the lifecycle table of
 * docs/engine.md, "Manual mode" - the owner paused the bot, the strategy was switched off, the monitor paused it, the bot became automatic
 * or moved to another account, the owner is leaving, the account was rejected. None of them sends anything, and none needs the code that
 * caused it to remember a proposal: a proposal is `cancelled` when its bot is not (any more) an active, manual bot on the account the
 * proposal was made for, with a usable key, a strategy that takes signals and an owner in good standing.
 *
 * Every close is one update guarded by `{state: 'waiting'}`, so it never overwrites an approval or a skip that landed in between. The
 * approval itself looks at the same facts, so a proposal that has not been cancelled YET is still refused.
 *
 * A proposal whose bot is gone is erased (a bot's proposals go with it); the delete in `remove.ts` does it, and this is the net for a race.
 */
export const reconcileProposals = async ({ now }: { now: () => Date }): Promise<number> => {
  const waiting = await ProposalModel.find({ state: 'waiting' })
    .sort({ _id: 1 })
    .limit(PROPOSALS_PER_TICK)
    .select('connectionId userId strategyId accountExchangeUid exchange')
    .lean();
  if (waiting.length === 0) return 0;

  const bots = new Map(
    (
      await ConnectionModel.find({ _id: { $in: waiting.map((p) => p.connectionId) } })
        .select('status mode account.isUsable account.exchangeUid account.exchange')
        .lean()
    ).map((bot) => [bot._id.toString(), bot]),
  );
  const strategies = new Map(
    (
      await BotModel.find({
        _id: { $in: [...new Set(waiting.map((p) => p.strategyId.toString()))] },
      })
        .select('status')
        .lean()
    ).map((strategy) => [strategy._id.toString(), strategy.status]),
  );
  const activeOwners = new Set(
    (
      await UserModel.find({
        _id: { $in: [...new Set(waiting.map((p) => p.userId.toString()))] },
        status: 'active',
      })
        .select('_id')
        .lean()
    ).map((owner) => owner._id.toString()),
  );

  const orphans: unknown[] = [];
  const toCancel: unknown[] = [];
  for (const proposal of waiting) {
    const bot = bots.get(proposal.connectionId.toString());
    if (bot === undefined) {
      orphans.push(proposal._id);
      continue;
    }
    const strategyStatus = strategies.get(proposal.strategyId.toString());
    const tradable =
      bot.status === 'active' &&
      bot.mode === 'manual' &&
      bot.account.isUsable &&
      bot.account.exchange === proposal.exchange &&
      bot.account.exchangeUid === proposal.accountExchangeUid &&
      strategyStatus !== undefined &&
      botAcceptsSignals(strategyStatus) &&
      activeOwners.has(proposal.userId.toString());
    if (!tradable) toCancel.push(proposal._id);
  }

  let closed = 0;
  if (toCancel.length > 0) {
    const at = now();
    const result = await ProposalModel.updateMany(
      { _id: { $in: toCancel }, state: 'waiting' },
      { $set: { state: 'cancelled', decidedAt: at } },
    );
    closed += result.modifiedCount;
  }
  if (orphans.length > 0) {
    const result = await ProposalModel.deleteMany({ _id: { $in: orphans }, state: 'waiting' });
    closed += result.deletedCount;
  }
  return closed;
};
