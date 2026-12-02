import type { Types } from 'mongoose';
import {
  exchangeIdSchema,
  exchangeNetworkSchema,
  UNFINISHED_ORDER_STATUSES,
  type OrderSkipReason,
} from '@app/shared';
import type { ExchangeAdapter, ExchangeAdapterRegistry } from '../../../exchanges/adapter.js';
import { OrderModel, UserModel } from '../../../platform/db/models.js';
import {
  healthOf,
  isAnswering,
  marketKey,
  readHealth,
} from '../../exchange-health/exchange-health.js';
import type { Logger } from '../../../platform/logger.js';
import type { AuditService } from '../../audit/audit.service.js';
import type { RealMoneyGate } from '../../connections/network/real-money-gate.js';
import { BOTS_PER_TICK } from '../engine.constants.js';
import { compactBot, needsSettling } from '../outage/compact-bot.js';
import { createMarketReporter } from '../outage/market-reporter.js';
import {
  acquireBotLock,
  diagnoseBlockedBot,
  releaseBotLock,
  type BlockedReason,
} from './bot-lock.js';
import { executeOrder } from './execute-order.js';
import type { ExecutionContext, OrderRecord } from './execution-context.js';
import { loadKeyedCredentials } from './load-credentials.js';
import type { KeyRejectedNotice } from './pause-for-rejected-key.js';
import { endUnconfirmed, failOrder, skipOrder } from './order-endings.js';
import { couldNotAsk } from './resolve-submitted.js';

export interface OrderRunDependencies {
  readonly adapters: ExchangeAdapterRegistry<ExchangeAdapter>;
  readonly encryptionKey: Buffer;
  readonly logger: Logger;
  readonly audit: AuditService;
  /** Who may send an order to the real market. */
  readonly realMoney: RealMoneyGate;
  readonly now: () => Date;
  /** Tells a bot's owner that the bot was stopped because the exchange refused its key. Never rejects. */
  readonly notifyKeyRejected: KeyRejectedNotice;
}

/**
 * The head of a bot's queue: the order that is in flight (`submitted`) if it has one - it was sent, it is asked about before anything else, and
 * the one-in-flight index would refuse any other intent anyway - and otherwise its oldest unfinished order in the order of the SIGNALS (ties
 * broken by the signal's id, the same tie-break the claim and the earlier-signal gate use).
 */
const findHead = async (connectionId: Types.ObjectId): Promise<OrderRecord | null> => {
  const inFlight = await OrderModel.findOne({ connectionId, status: 'submitted' }).lean();
  if (inFlight !== null) return inFlight;
  return OrderModel.findOne({ connectionId, status: { $in: UNFINISHED_ORDER_STATUSES } })
    .sort({ signalReceivedAt: 1, signalId: 1 })
    .lean();
};

/** Whether the order's time has come (a retry or a pause sets a later one). */
const isDue = (order: OrderRecord, now: Date): boolean =>
  order.nextAttemptAt === undefined ||
  order.nextAttemptAt === null ||
  order.nextAttemptAt.getTime() <= now.getTime();

/** The skip reason of an order that was never sent, by why its bot could not be taken. */
const SKIP_REASON_OF: Readonly<Record<Exclude<BlockedReason, 'locked'>, OrderSkipReason>> = {
  gone: 'connection_gone',
  account_changed: 'account_changed',
  not_active: 'bot_not_active',
  account_unusable: 'account_unusable',
  mode_changed: 'mode_changed',
};

/**
 * The bot could not be taken, and another worker holding it is not the reason. An order that was never sent is skipped, with the reason.
 * An order that was sent cannot be asked about any more - the account it went to is not reachable (the bot moved, or is gone) - so it ends
 * `unconfirmed`: the record never says "no trade" for an order that may have traded.
 */
const closeBlockedOrder = async (
  order: OrderRecord,
  reason: Exclude<BlockedReason, 'locked'>,
  ctx: Pick<ExecutionContext, 'logger' | 'audit' | 'now'>,
): Promise<void> => {
  // A bot that is gone together with its owner: the order was written in the instant between an account's deletion sweeps and holds data of a
  // person who no longer exists. It is erased, not kept (a bot deleted by its owner, who is still here, keeps its orders).
  if (reason === 'gone' && (await UserModel.exists({ _id: order.userId })) === null) {
    await OrderModel.deleteOne({ _id: order._id, status: order.status });
    ctx.logger.info({ orderId: order._id.toString() }, 'An order of a deleted account was erased');
    return;
  }
  if (order.status === 'pending') {
    await skipOrder(order, 'pending', SKIP_REASON_OF[reason], ctx);
    return;
  }
  await endUnconfirmed(order, SKIP_REASON_OF[reason], ctx);
};

/**
 * One bot's turn: take the bot, read its queue's head AGAIN under the lock (another worker may have moved it since the scan), open the key
 * for this step, work on the order, and always give the bot back. Everything that was checked before is checked again inside the lock.
 */
const handleBot = async (
  connectionId: Types.ObjectId,
  deps: OrderRunDependencies,
): Promise<void> => {
  // What waits for its owner, and a pair of opposite actions cut off half way, are settled BEFORE the head is chosen: a newer order never goes
  // out past an older one that waits, nor the survivor of a pair alone. (Its market answers: only such bots reach here.)
  if (await needsSettling(connectionId)) {
    await compactBot({ connectionId, marketAnswers: true, now: deps.now(), logger: deps.logger });
  }
  const head = await findHead(connectionId);
  if (head === null || !isDue(head, deps.now())) return;
  // The adapter of the network the order was made for, and no other: an order of one market never meets the other's adapter.
  const adapter = deps.adapters.resolve(head.exchange, head.network);
  if (adapter === undefined) return;
  // Asked again for every bot: the first failure of this tick stops every other bot of the same market.
  const market = { exchange: head.exchange, network: head.network };
  if (!isAnswering(await healthOf(market))) return;

  const request = {
    connectionId,
    account: {
      exchange: head.exchange,
      network: head.network,
      exchangeUid: head.accountExchangeUid,
    },
    // An order that was sent is asked about even when the bot is paused; one that was not is sent only while the bot is on.
    requireActive: head.status === 'pending',
    // An automatic order that was never sent is sent only while the bot is automatic; an approved one is the owner's own decision.
    requireAuto:
      head.status === 'pending' && (head.approvedAt === undefined || head.approvedAt === null),
  };
  const lock = await acquireBotLock(request);
  if (lock === null) {
    const reason = await diagnoseBlockedBot(request);
    if (reason !== 'locked') await closeBlockedOrder(head, reason, deps);
    return;
  }

  try {
    const order = await findHead(connectionId);
    if (order === null || !order._id.equals(head._id) || order.status !== head.status) return;
    if (!isDue(order, deps.now())) return;
    // Looked at AGAIN under the lock, before a send: another worker may be closing a pair of which this order is one half. Never for a sent
    // order, which is only asked about.
    if (order.status === 'pending' && (await needsSettling(connectionId))) return;

    const keyed = await loadKeyedCredentials({ connectionId, encryptionKey: deps.encryptionKey });
    if (keyed === null) {
      // Our fault, not the exchange's: the key will not open. Nothing is sent, and a sent order cannot be asked about.
      deps.logger.error({ orderId: order._id.toString() }, 'A bot key could not be opened');
      if (order.status === 'pending') {
        await failOrder(
          order,
          'pending',
          { status: 'failed', failureKind: 'unknown', error: 'keys_unreadable' },
          deps,
        );
      } else {
        await couldNotAsk(order, deps);
      }
      return;
    }
    await executeOrder(order, {
      adapter,
      credentials: keyed.credentials,
      keyIv: keyed.keyIv,
      logger: deps.logger,
      audit: deps.audit,
      realMoney: deps.realMoney,
      now: deps.now,
      market: createMarketReporter({ market, logger: deps.logger, now: deps.now }),
      lockMsLeft: () => lock.until.getTime() - Date.now(),
      notifyKeyRejected: deps.notifyKeyRejected,
    });
  } finally {
    await releaseBotLock(lock);
  }
};

/**
 * The order side of one tick: find the bots that have an order due, and give each one turn. A bot's orders run one at a time, in the order of
 * their signals; different bots never wait for each other. A bot whose step throws is logged by its error's name only - never its message or
 * the error itself, which can carry a signed request - and does not stop the others.
 */
export const runOrders = async (deps: OrderRunDependencies): Promise<{ bots: number }> => {
  const now = deps.now();
  // Every exchange and network this deployment has an adapter for, and that answers: an order of another market is left alone, and one of a
  // market that does not answer waits for the outage stage. Kept out of the query, so their old orders cannot fill the tick and starve the rest.
  const health = await readHealth();
  const markets = exchangeIdSchema.options.flatMap((exchange) =>
    exchangeNetworkSchema.options
      .filter((network) => deps.adapters.resolve(exchange, network) !== undefined)
      .filter((network) => isAnswering(health.get(marketKey({ exchange, network }))))
      .map((network) => ({ exchange, network })),
  );
  if (markets.length === 0) return { bots: 0 };

  const due = await OrderModel.find({
    status: { $in: UNFINISHED_ORDER_STATUSES },
    $and: [
      { $or: markets },
      {
        $or: [
          { nextAttemptAt: { $exists: false } },
          { nextAttemptAt: null },
          { nextAttemptAt: { $lte: now } },
        ],
      },
    ],
  })
    .sort({ signalReceivedAt: 1, signalId: 1 })
    .limit(BOTS_PER_TICK * 5)
    .select('connectionId')
    .lean();

  const bots = new Map<string, Types.ObjectId>();
  for (const order of due) bots.set(order.connectionId.toString(), order.connectionId);

  let handled = 0;
  for (const connectionId of [...bots.values()].slice(0, BOTS_PER_TICK)) {
    try {
      await handleBot(connectionId, deps);
      handled += 1;
    } catch (error) {
      deps.logger.error(
        { botId: connectionId.toString(), error: error instanceof Error ? error.name : 'unknown' },
        'A bot step failed',
      );
    }
  }
  return { bots: handled };
};
