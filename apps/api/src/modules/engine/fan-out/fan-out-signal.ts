import { clientOrderIdFor } from '../../orders/client-order-id.js';
import { OrderModel, SignalModel } from '../../../platform/db/models.js';
import { ORDER_VALIDITY_MS } from '../engine.constants.js';
import { findEligibleConnections, type FanOutSignal } from './eligible-connections.js';

/** Whether a bulk write failed only because an order of this signal and bot already exists (a fan-out run twice, or two workers at once). */
const onlyDuplicates = (error: unknown): boolean => {
  const writeErrors = (error as { writeErrors?: Array<{ code?: number }> } | null)?.writeErrors;
  return (
    Array.isArray(writeErrors) &&
    writeErrors.length > 0 &&
    writeErrors.every((e) => e.code === 11000)
  );
};

/**
 * The signal's step: one `pending` order for every bot that may trade it, then the signal is `completed`. It never calls the exchange.
 *
 * Each order is an upsert on (signal, bot) - the unique index of the same pair - so running the fan-out again, after a crash or at the same
 * moment on two workers, writes nothing twice. The order keeps what the worker needs later, so it need not look at the signal again:
 * the strategy, the signal's own time (the order of a bot's orders is the order of its signals), the time after which it is stale, and
 * the account it was made for, as it was.
 */
export const fanOutSignal = async ({
  signal,
  now,
}: {
  signal: FanOutSignal;
  now: () => Date;
}): Promise<{ ordersCreated: number }> => {
  const eligible = await findEligibleConnections(signal);
  const notAfter = new Date(signal.receivedAt.getTime() + ORDER_VALIDITY_MS);

  let ordersCreated = 0;
  if (eligible.length > 0) {
    try {
      const result = await OrderModel.bulkWrite(
        eligible.map((bot) => ({
          updateOne: {
            filter: { signalId: signal._id, connectionId: bot.connectionId },
            update: {
              $setOnInsert: {
                userId: bot.userId,
                strategyId: signal.botId,
                exchange: bot.exchange,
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
      ordersCreated = result.upsertedCount;
    } catch (error) {
      // An order of this pair is already there: that is the guarantee working, not a failure.
      if (!onlyDuplicates(error)) throw error;
    }
  }

  await SignalModel.updateOne(
    { _id: signal._id, status: 'processing' },
    { $set: { status: 'completed', processedAt: now() }, $unset: { lockedAt: 1, lockedBy: 1 } },
  );
  return { ordersCreated };
};
