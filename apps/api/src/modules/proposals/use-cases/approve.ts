import { Types, type QueryFilter } from 'mongoose';
import { NotFoundError } from '../../../platform/http/errors.js';
import type { Logger } from '../../../platform/logger.js';
import { BotModel, ConnectionModel, UserModel } from '../../../platform/db/models.js';
import type { AuditService } from '../../audit/audit.service.js';
import { writeOrderOfApproval } from '../../orders/order-from-proposal.js';
import { exchangeNotAnswering } from '../../exchange-health/exchange-health.errors.js';
import { healthOf, isInDownSeries } from '../../exchange-health/exchange-health.js';
import type { ExchangeId, ExchangeNetwork } from '@app/shared';
import {
  ProposalNotRecordedError,
  proposalExpired,
  proposalNotTradable,
  proposalNotWaiting,
} from '../proposal.errors.js';
import { toProposalView } from '../proposal.helpers.js';
import { ProposalModel, type Proposal } from '../proposal.model.js';
import { isTradable } from '../proposal-tradable.js';
import type { ProposalService } from '../proposal.types.js';

const NOT_FOUND_MESSAGE = 'Proposal not found';

export interface ApproveDependencies {
  readonly audit: AuditService;
  readonly logger: Logger;
  readonly now: () => Date;
}

/**
 * Approves a waiting proposal. The decision is ONE atomic update - `waiting` to `approved`, by the proposal's id AND its owner, only while its
 * cap has not passed by the DATABASE's clock - and everything after it follows from that row: a second press, or two at once, finds it no longer
 * waiting and trades nothing. The order is then written by the same function the worker uses to finish an approval the request could not
 * finish, under the same unique (signal, bot) index every order has. Nothing here calls the exchange.
 *
 * Before the claim: the person's own proposal (another's reads like a missing one), still waiting, and its bot can still trade it (the facts
 * the worker's cleanup reads; the order's own execution checks the bot and the account again under the lock), and its exchange has not failed a
 * whole series of tries - the order could only wait and come back to them, so it is refused now (docs/engine.md, ADR-7). The decision is written to
 * the security log BEFORE it is made and awaited, so one that cannot be recorded is not made.
 *
 * An approval after the warning time is accepted the same way: the page shows the warning first, and the order's validity counts from here.
 */
export const createApproveProposal =
  ({ audit, logger, now }: ApproveDependencies): ProposalService['approve'] =>
  async (id, userId, meta) => {
    const entry = {
      actorUserId: userId,
      targetType: 'proposal' as const,
      targetId: id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    };
    const fail = (reason: string): void =>
      audit.record({
        action: 'proposal.approve',
        outcome: 'failure',
        ...entry,
        metadata: { reason },
      });

    if (!Types.ObjectId.isValid(id)) throw new NotFoundError(NOT_FOUND_MESSAGE);
    const proposal = await ProposalModel.findOne({ _id: id, userId }).lean();
    if (proposal === null) throw new NotFoundError(NOT_FOUND_MESSAGE);
    if (proposal.state !== 'waiting') {
      fail('not_waiting');
      throw proposalNotWaiting();
    }

    const [bot, strategy, owner] = await Promise.all([
      ConnectionModel.findOne({ _id: proposal.connectionId, userId })
        .select('status mode account.isUsable account.exchange account.network account.exchangeUid')
        .lean(),
      BotModel.findById(proposal.strategyId).select('status').lean(),
      UserModel.exists({ _id: userId, status: 'active' }),
    ]);
    if (
      bot === null ||
      !isTradable({
        proposal,
        bot,
        strategyStatus: strategy?.status,
        ownerActive: owner !== null,
      })
    ) {
      fail('not_tradable');
      throw proposalNotTradable();
    }
    const market = {
      exchange: proposal.exchange as ExchangeId,
      network: proposal.network as ExchangeNetwork,
    };
    if (isInDownSeries(await healthOf(market))) {
      fail('exchange_not_answering');
      throw exchangeNotAnswering();
    }

    try {
      await audit.recordStrict({
        action: 'proposal.approve',
        ...entry,
        metadata: { connectionId: proposal.connectionId.toString(), side: proposal.side },
      });
    } catch {
      throw new ProposalNotRecordedError();
    }

    const filter: QueryFilter<Proposal> = {
      _id: new Types.ObjectId(id),
      userId: new Types.ObjectId(userId),
      state: 'waiting',
      // Not past the cap, by the database's clock: the worker's expiry and this claim cannot both be right about the same moment.
      $expr: { $gt: ['$expiresAt', '$$NOW'] },
    };
    const claimed = await ProposalModel.findOneAndUpdate(
      filter,
      [{ $set: { state: 'approved', decidedAt: '$$NOW' } }],
      { returnDocument: 'after', updatePipeline: true },
    ).lean();

    if (claimed === null) {
      // Someone decided first (another tab, a newer signal, the worker), or the cap passed while the request was on its way.
      const current = await ProposalModel.findOne({ _id: id, userId }).select('state').lean();
      if (current === null) throw new NotFoundError(NOT_FOUND_MESSAGE);
      if (current.state !== 'waiting') {
        fail('not_waiting');
        throw proposalNotWaiting();
      }
      fail('expired');
      throw proposalExpired();
    }

    try {
      const { decidedAt } = claimed;
      if (decidedAt === null || decidedAt === undefined) {
        throw new Error('The claimed proposal has no time of decision');
      }
      await writeOrderOfApproval({ ...claimed, decidedAt }, now());
    } catch (error) {
      // The decision stands: the worker finishes the order (`finish-approvals.ts`). Only the kind of the error is logged.
      logger.warn(
        { proposalId: id, error: error instanceof Error ? error.name : 'unknown' },
        'The order of an approval could not be written; the worker will finish it',
      );
    }
    return toProposalView(claimed, now());
  };
