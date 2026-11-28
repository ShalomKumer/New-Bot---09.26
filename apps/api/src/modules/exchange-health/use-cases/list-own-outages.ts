import type { ExchangeId, ExchangeNetwork, ExchangeOutageView } from '@app/shared';
import { ConnectionModel, OrderModel } from '../../../platform/db/models.js';
import { isInDownSeries, marketKey, readHealth, type HealthRow } from '../exchange-health.js';
import { toOutageView } from '../exchange-status.helpers.js';

/** More than a person can have: a bot has at most one open action, and a person runs a bot of each strategy once. */
const LIST_LIMIT = 100;

/** The states of an order that still waits for its exchange. One that waits for its owner is on the list of held orders. */
const WAITING_FOR_THE_EXCHANGE = ['pending', 'submitted'] as const;

/** The exchanges of the person's own bots that are not working, with what waits for each. */
export type ListOwnOutages = (userId: string) => Promise<ExchangeOutageView[]>;

/** The key of the market a row or an order is for. */
const keyOf = (of: { exchange: string; network: string }): string =>
  marketKey({ exchange: of.exchange as ExchangeId, network: of.network as ExchangeNetwork });

/** The rows of the markets an approval or a renewal is refused for: the very rule the refusal uses (`isInDownSeries`). */
const outageRows = async (): Promise<HealthRow[]> =>
  [...(await readHealth()).values()].filter(isInDownSeries);

/**
 * Reads which of the caller's own bots stand on an exchange that failed a whole series of tries, and their orders that still wait for it.
 * Every query carries the owner, a market the caller has no bot on is not mentioned, and nothing is read about bots while every exchange works.
 */
export const createListOwnOutages = (): ListOwnOutages => async (userId) => {
  const rows = await outageRows();
  if (rows.length === 0) return [];

  const bots = await ConnectionModel.find({ userId })
    .select('account.exchange account.network')
    .lean();
  const mine = rows
    .map((row) => ({
      row,
      connectionIds: bots
        .filter((bot) => keyOf(bot.account) === keyOf(row))
        .map((bot) => bot._id.toString()),
    }))
    .filter(({ connectionIds }) => connectionIds.length > 0)
    .sort((a, b) => keyOf(a.row).localeCompare(keyOf(b.row)));
  if (mine.length === 0) return [];

  const orders = await OrderModel.find({
    userId,
    status: { $in: WAITING_FOR_THE_EXCHANGE },
    $or: mine.map(({ row }) => ({ exchange: row.exchange, network: row.network })),
  })
    .sort({ signalReceivedAt: -1, _id: -1 })
    .limit(LIST_LIMIT)
    .lean();

  return mine.map(({ row, connectionIds }) =>
    toOutageView({
      row,
      connectionIds,
      orders: orders.filter(
        (order) =>
          keyOf(order) === keyOf(row) && connectionIds.includes(order.connectionId.toString()),
      ),
    }),
  );
};
