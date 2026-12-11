import type {
  BotBalance,
  BotNumbers,
  BotNumbersEntry,
  HomeTotals,
  NetworkTotals,
} from '@app/shared';
import type { Connection } from '../../../api/botsClient.js';
import { UNKNOWN_STRATEGY_NAME } from '../../../lib/bots/botWords.js';
import { addDecimals } from '../../../lib/money/addDecimals.js';

/**
 * The money of the signed-in home (2026-12-10): real money only. Nothing that is not real money is counted, listed or summed on this page
 * - the owner's decision, "anything that is not real money will not appear on the site for now" - but a NOTE about any bot (a strategy
 * switched off, a lost link) still shows, so that no problem is hidden (`PanelNotes` is given every bot).
 */
export const isRealMoney = (connection: Connection): boolean =>
  connection.account.network === 'mainnet';

/** The bots on the real exchange, in the order the API gave them. */
export const realBotsOf = (connections: readonly Connection[]): readonly Connection[] =>
  connections.filter(isRealMoney);

/** The block of totals of the real exchange, or none when no bot of the person is on it. */
export const realTotalsOf = (totals: HomeTotals): NetworkTotals | null =>
  totals.networks.find((block) => block.network === 'mainnet') ?? null;

/** The numbers of each bot by the id of its connection. */
export const numbersById = (entries: readonly BotNumbersEntry[]): ReadonlyMap<string, BotNumbers> =>
  new Map(entries.map((entry) => [entry.connectionId, entry.numbers]));

/** What the open positions of several bots cost together, per quote coin: different coins are never added. */
export interface PositionSum {
  readonly asset: string;
  readonly cost: string;
  readonly positions: number;
}

/**
 * The cost of the open positions of the given bots, summed exactly per quote coin. A coin whose sum cannot be made (a figure that is not a
 * decimal) is left out and never guessed. Empty when no bot holds a coin it bought and has not sold.
 */
export const openPositionSums = (
  entries: readonly BotNumbersEntry[],
  ids: ReadonlySet<string>,
): readonly PositionSum[] => {
  const costs = new Map<string, string[]>();
  for (const { connectionId, numbers } of entries) {
    if (!ids.has(connectionId)) continue;
    for (const position of numbers.openPositions) {
      const list = costs.get(position.quoteAsset) ?? [];
      list.push(position.cost);
      costs.set(position.quoteAsset, list);
    }
  }

  const sums: PositionSum[] = [];
  for (const [asset, list] of costs) {
    const cost = addDecimals(list);
    if (cost !== null) sums.push({ asset, cost, positions: list.length });
  }
  return sums;
};

/** One bot's part of the free balance, as the ring and its legend show it. */
export interface BalanceShare {
  readonly connectionId: string;
  readonly name: string;
  readonly label: string;
  readonly asset: string;
  readonly free: string;
  /** Tenths of a percent; the shares of one ring add up to exactly 1000. */
  readonly permille: number;
}

/**
 * How the free balance is divided between the bots - only where it says something: bots that hold the SAME coin and have had their
 * balance read. ONE bot is a whole ring, 100%, as the owner asked on 2026-12-11 ("data from one bot too") - but only when it is the person's
 * only bot: with several bots and one balance read, "100%" would claim a whole that is not known. A mix of coins, nothing read or no money
 * is `null` and the page says why. The shares are tenths of a percent by the largest remainder, so they always add up to 100.
 */
export const balanceShares = (
  bots: readonly Connection[],
  numbers: ReadonlyMap<string, BotNumbers>,
): readonly BalanceShare[] | null => {
  const read: { connection: Connection; balance: BotBalance; value: number }[] = [];
  for (const connection of bots) {
    const balance = numbers.get(connection.id)?.balance ?? null;
    if (balance === null) continue;
    const value = Number(balance.free);
    if (!Number.isFinite(value) || value < 0) return null;
    read.push({ connection, balance, value });
  }

  const first = read[0];
  if (first === undefined) return null;
  // One piece is the whole only when the bot is the only one the person has.
  if (read.length < 2 && bots.length > 1) return null;
  if (read.some((entry) => entry.balance.asset !== first.balance.asset)) return null;
  const total = read.reduce((sum, entry) => sum + entry.value, 0);
  if (total <= 0) return null;

  const exact = read.map((entry) => (entry.value / total) * 1000);
  const floors = exact.map((value) => Math.floor(value));
  let left = 1000 - floors.reduce((sum, value) => sum + value, 0);
  const byRemainder = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of byRemainder) {
    if (left <= 0) break;
    floors[index] = (floors[index] ?? 0) + 1;
    left -= 1;
  }

  return read.map((entry, index) => ({
    connectionId: entry.connection.id,
    name: entry.connection.bot?.name ?? UNKNOWN_STRATEGY_NAME,
    label: entry.connection.account.label,
    asset: entry.balance.asset,
    free: entry.balance.free,
    permille: floors[index] ?? 0,
  }));
};
