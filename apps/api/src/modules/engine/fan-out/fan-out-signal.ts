import { clientOrderIdFor } from '../../orders/client-order-id.js';
import { OrderModel, SignalModel } from '../../../platform/db/models.js';
import { ORDER_VALIDITY_MS } from '../engine.constants.js';
import { hasEarlierOpenSignal } from '../execution/signal-order-gate.js';
import { settleAfterFanOut } from '../outage/settle-after-fan-out.js';
import type { Logger } from '../../../platform/logger.js';
import { settleProposal } from '../proposals/settle-proposal.js';
import {
  findEligibleConnections,
  type EligibleConnection,
  type FanOutSignal,
} from './eligible-connections.js';
import { requeueSignal } from './requeue-signal.js';

/** Whether a bulk write failed only because an order of this signal and bot already exists (a fan-out run twice, or two workers at once). */
const onlyDuplicates = (error: unknown): boolean => {
  const writeErrors = (error as { writeErrors?: Array<{ code?: number }> } | null)?.writeErrors;
  return (
    Array.isArray(writeErrors) &&
    writeErrors.length > 0 &&
    writeErrors.every((e) => e.code === 11000)
  );
};

/** One `pending` order for every automatic bot, each an upsert on the unique (signal, bot) pair. Returns how many were new. */
const writeOrders = async (
  signal: FanOutSignal,
  bots: readonly EligibleConnection[],
): Promise<number> => {
  if (bots.length === 0) return 0;
  const notAfter = new Date(signal.receivedAt.getTime() + ORDER_VALIDITY_MS);
  try {
    const result = await OrderModel.bulkWrite(
      bots.map((bot) => ({
        updateOne: {
          filter: { signalId: signal._id, connectionId: bot.connectionId },
          update: {
            $setOnInsert: {
              userId: bot.userId,
              strategyId: signal.botId,
              exchange: bot.exchange,
              network: bot.network,
              symbol: signal.symbol,
              side: signal.action,
              type: 'market',
              clientOrderId: clientOrderIdFor(signal._id.toString(), bot.connectionId.toString()),
              status: 'pending',
              attempts: 0,
              signalReceivedAt: signal.receivedAt,
              notAfter,
              accountExchangeUid: bot.exchangeUid,
              accountLabel: bot.accountLabel,
            },
          },
          upsert: true,
        },
      })),
      { ordered: false },
    );
    return result.upsertedCount;
  } catch (error) {
    // An order of this pair is already there: that is the guarantee working, not a failure.
    if (!onlyDuplicates(error)) throw error;
    return 0;
  }
};

/** What a fan-out did for one signal. */
export interface FanOutResult {
  readonly ordersCreated: number;
  /** Proposals that now wait (a new one, or one that took the place of an older one). */
  readonly proposalsWaiting: number;
  /** The signal was put back: an earlier signal of its strategy is still open, and a proposal must come after it. */
  readonly deferred: boolean;
}

/**
 * The signal's step: for every bot that may trade it, an order (an automatic bot) or a proposal (a manual bot), then the signal is
 * `completed`. It never calls the exchange.
 *
 * Each order is an upsert on (signal, bot) - the unique index of the same pair - so running the fan-out again, after a crash or at the same
 * moment on two workers, writes nothing twice. The order keeps what the worker needs later, so it need not look at the signal again:
 * the strategy, the signal's own time (the order of a bot's orders is the order of its signals), the time after which it is stale, and
 * the account it was made for, as it was.
 *
 * The orders are written first, and are gated at their execution. A PROPOSAL is different: a new one replaces or cancels the one that waits, so
 * it must be made after every earlier signal of the strategy has made its own. While an earlier signal is open, the signal is put back for a
 * moment (`requeueSignal`) and the orders already written stay written, so nothing is lost and nothing is written twice. A bot whose proposal
 * could not be settled does not hold the others back: they are all tried, and the signal is left for the reaper if any failed.
 *
 * Where an older action of a bot waits (for its owner, or because its market does not answer), the new alert settles it before the signal is
 * completed (`settleAfterFanOut`, docs/engine.md, ADR-7).
 */
export const fanOutSignal = async ({
  signal,
  now,
  workerId,
  logger,
}: {
  signal: FanOutSignal;
  now: () => Date;
  /** The worker holding the signal; defaults to the one named on the claimed signal. */
  workerId?: string;
  /** Where a closed waiting action is logged. */
  logger?: Logger;
}): Promise<FanOutResult> => {
  const eligible = await findEligibleConnections(signal);
  const ordersCreated = await writeOrders(
    signal,
    eligible.filter((bot) => bot.mode === 'auto'),
  );

  const manual = eligible.filter((bot) => bot.mode === 'manual');
  let proposalsWaiting = 0;
  if (manual.length > 0) {
    const earlierOpen = await hasEarlierOpenSignal({
      strategyId: signal.botId,
      signalId: signal._id,
      signalReceivedAt: signal.receivedAt,
    });
    if (earlierOpen) {
      const holder = workerId ?? signal.lockedBy ?? undefined;
      if (holder === undefined) throw new Error('A signal that is not held cannot be put back');
      await requeueSignal({ signalId: signal._id, workerId: holder, now });
      return { ordersCreated, proposalsWaiting: 0, deferred: true };
    }

    const failures: unknown[] = [];
    for (const bot of manual) {
      try {
        const outcome = await settleProposal({ signal, bot, now: now() });
        if (outcome === 'waiting' || outcome === 'replaced_older') proposalsWaiting += 1;
      } catch (error) {
        failures.push(error);
      }
    }
    // Every bot was tried; the signal stays `processing` and the reaper gives it back, and the settling is safe to run again.
    if (failures.length > 0) throw failures[0];
  }

  await settleAfterFanOut({ bots: eligible, now, logger, signalId: signal._id });

  await SignalModel.updateOne(
    { _id: signal._id, status: 'processing' },
    { $set: { status: 'completed', processedAt: now() }, $unset: { lockedAt: 1, lockedBy: 1 } },
  );
  return { ordersCreated, proposalsWaiting, deferred: false };
};
