import type { ExchangeId, ExchangeNetwork } from '@app/shared';
import { BotModel, ConnectionModel, UserModel } from '../../../../platform/db/models.js';
import type { AuditService } from '../../../audit/audit.service.js';
import { ORDER_VALIDITY_MS } from '../../../engine/engine.constants.js';
import { newestSignalAfter } from '../../../engine/outage/newer-signals.js';
import { exchangeNotAnswering } from '../../../exchange-health/exchange-health.errors.js';
import { healthOf, isInDownSeries } from '../../../exchange-health/exchange-health.js';
import { OrderModel } from '../../order.model.js';
import { heldBlocker } from '../held-blocker.js';
import {
  heldOrderNotTradable,
  heldOrderNotWaiting,
  heldOrderSuperseded,
  OrderDecisionNotRecordedError,
} from '../held.errors.js';
import type { HeldOrderService } from '../held.types.js';
import { findOwnHeld } from './find-own-held.js';

export interface ResumeDependencies {
  readonly audit: AuditService;
  readonly now: () => Date;
}

/**
 * Renews an order that waits for its owner. The decision is ONE atomic update - `held` to `pending`, by the order's id AND its owner - so a
 * second press, a dismissal or the system's close at the same moment lets only one of them through. It is the owner's own decision for the price
 * of this moment: it is good for the usual validity from now, its count of failures starts again, and another long outage hands it back rather
 * than send it by itself. Nothing in the request calls the exchange; the worker sends it with every guard an order has (the lock, the account
 * check, the owner of real money, the intent first).
 *
 * Before the claim: it is their own order and waits; its bot can still trade it (`heldBlocker`); its exchange has not failed a whole series of
 * tries (it could only wait again); and no newer alert of the strategy came since (a newer alert cancels or replaces it). The decision is written
 * to the security log BEFORE it is made and awaited. Open to an owner who has not accepted the newest documents, like an approval: an order that
 * waits may be the way out of a position.
 */
export const createResumeHeldOrder =
  ({ audit, now }: ResumeDependencies): HeldOrderService['resume'] =>
  async (id, userId, meta) => {
    const entry = {
      actorUserId: userId,
      targetType: 'order' as const,
      targetId: id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    };
    const refused = (reason: string): void =>
      audit.record({ action: 'order.resume', outcome: 'failure', ...entry, metadata: { reason } });

    const order = await findOwnHeld(id, userId, refused);

    const [bot, strategy, owner] = await Promise.all([
      ConnectionModel.findOne({ _id: order.connectionId, userId })
        .select('status mode account.isUsable account.exchange account.network account.exchangeUid')
        .lean(),
      BotModel.findById(order.strategyId).select('status').lean(),
      UserModel.exists({ _id: userId, status: 'active' }),
    ]);
    const blocker = heldBlocker({
      order,
      bot,
      strategyStatus: strategy?.status,
      ownerActive: owner !== null,
    });
    if (blocker !== null) {
      refused(blocker);
      throw heldOrderNotTradable();
    }
    const market = {
      exchange: order.exchange as ExchangeId,
      network: order.network as ExchangeNetwork,
    };
    if (isInDownSeries(await healthOf(market))) {
      refused('exchange_not_answering');
      throw exchangeNotAnswering();
    }
    if ((await newestSignalAfter(order)) !== null) {
      refused('superseded');
      throw heldOrderSuperseded();
    }

    try {
      await audit.recordStrict({
        action: 'order.resume',
        ...entry,
        metadata: { connectionId: order.connectionId.toString(), side: order.side },
      });
    } catch {
      throw new OrderDecisionNotRecordedError();
    }

    const at = now();
    const result = await OrderModel.updateOne(
      { _id: order._id, userId, status: 'held' },
      {
        $set: {
          status: 'pending',
          resumedAt: at,
          notAfter: new Date(at.getTime() + ORDER_VALIDITY_MS),
          exchangeFailures: 0,
          attemptsAtRenewal: order.attempts,
        },
        $unset: {
          nextAttemptAt: 1,
          releasedAt: 1,
          unconfirmedFrom: 1,
          heldCheckedAt: 1,
          outageStartedAt: 1,
          outageWentDown: 1,
          outageUnwatched: 1,
        },
      },
    );
    if (result.modifiedCount !== 1) {
      refused('not_waiting');
      throw heldOrderNotWaiting();
    }
    // An alert that came while the decision was being written: put the order back, for that alert to settle. When the worker already took
    // it (the write misses), the renewal came first and stands.
    if ((await newestSignalAfter(order)) !== null) {
      const back = await OrderModel.updateOne(
        { _id: order._id, status: 'pending', resumedAt: at, attempts: order.attempts },
        { $set: { status: 'held' }, $unset: { resumedAt: 1 } },
      );
      if (back.modifiedCount === 1) {
        refused('superseded');
        throw heldOrderSuperseded();
      }
    }
  };
