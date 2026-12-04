import type { Types } from 'mongoose';
import {
  BotModel,
  ConnectionModel,
  ProposalModel,
  UserModel,
  type Proposal,
} from '../../../platform/db/models.js';
import { isTradable } from '../../proposals/proposal-tradable.js';
import { PROPOSALS_PER_TICK } from '../engine.constants.js';

/** The fields of a waiting proposal the check reads. */
type WaitingRow = Pick<
  Proposal,
  'connectionId' | 'userId' | 'strategyId' | 'accountExchangeUid' | 'exchange' | 'network'
> & { _id: Types.ObjectId };

/**
 * Closes the waiting proposals that can no longer be traded: the one place that knows every row of the lifecycle table of
 * docs/engine.md, "Manual mode" - the owner paused the bot, the strategy was switched off, the monitor paused it, the bot became automatic
 * or moved to another account, the owner is leaving, the account was rejected. None of them sends anything, and none needs the code that
 * caused it to remember a proposal: a proposal is `cancelled` when its bot is not (any more) an active, manual bot on the account the
 * proposal was made for, with a usable key, a strategy that takes signals and an owner in good standing.
 *
 * A proposal has no time limit (ADR-11), so one that waits for months must still be looked at: every tick goes through ALL the waiting
 * proposals, a page at a time in the order of their bot (the partial unique index of one waiting proposal per bot serves exactly this), and
 * none can be left out by the ones before it.
 *
 * Every close is one update guarded by `{state: 'waiting'}`, so it never overwrites an approval or a skip that landed in between. The
 * approval itself looks at the same facts, so a proposal that has not been cancelled YET is still refused.
 *
 * A proposal whose bot is gone is erased (a bot's proposals go with it); the delete in `remove.ts` does it, and this is the net for a race.
 */
export const reconcileProposals = async ({ now }: { now: () => Date }): Promise<number> => {
  let closed = 0;
  let after: Types.ObjectId | undefined;
  for (;;) {
    const page = await ProposalModel.find({
      state: 'waiting',
      ...(after === undefined ? {} : { connectionId: { $gt: after } }),
    })
      .sort({ connectionId: 1 })
      .limit(PROPOSALS_PER_TICK)
      .select('connectionId userId strategyId accountExchangeUid exchange network')
      .lean();
    if (page.length === 0) return closed;
    closed += await reconcilePage(page, now);
    if (page.length < PROPOSALS_PER_TICK) return closed;
    after = page[page.length - 1]?.connectionId;
  }
};

/** The waiting proposals of one page: which can no longer be traded is cancelled, and the ones whose bot is gone are erased. */
const reconcilePage = async (waiting: readonly WaitingRow[], now: () => Date): Promise<number> => {
  const bots = new Map(
    (
      await ConnectionModel.find({ _id: { $in: waiting.map((p) => p.connectionId) } })
        .select('status mode account.isUsable account.exchangeUid account.exchange account.network')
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
    const tradable = isTradable({
      proposal,
      bot,
      strategyStatus: strategies.get(proposal.strategyId.toString()),
      ownerActive: activeOwners.has(proposal.userId.toString()),
    });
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
