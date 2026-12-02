import { z } from 'zod';

/** A reusable "is this move allowed" check against a `{from: [...allowed to]}` table. */
export const canTransition = <S extends string>(
  table: Readonly<Record<S, readonly S[]>>,
  from: S,
  to: S,
): boolean => table[from].includes(to);

/**
 * A bot is the public thing users subscribe to: one strategy on one pair and
 * timeframe. `paused` stops new signals being acted on without deleting the
 * bot or anyone's connections - this is also the per-bot emergency stop.
 */
export const botStatusSchema = z.enum(['draft', 'active', 'paused', 'retired']);
export type BotStatus = z.infer<typeof botStatusSchema>;

/** Only an `active` bot may execute an incoming signal. */
export const botAcceptsSignals = (status: BotStatus): boolean => status === 'active';

/**
 * Allowed admin-driven lifecycle moves. `retired` is terminal - a bot is never
 * revived, so undoing a mistake means publishing a new one, never reusing the
 * old key (the key is immutable and TradingView alerts already point at it).
 */
export const BOT_STATUS_TRANSITIONS: Readonly<Record<BotStatus, readonly BotStatus[]>> = {
  draft: ['active', 'retired'],
  active: ['paused', 'retired'],
  paused: ['active', 'retired'],
  retired: [],
};

/** Whether an admin may move a bot from one status to another (`BOT_STATUS_TRANSITIONS`). */
export const canTransitionBotStatus = (from: BotStatus, to: BotStatus): boolean =>
  canTransition(BOT_STATUS_TRANSITIONS, from, to);

/**
 * The public identifier TradingView puts in its webhook payload to say which
 * bot a signal belongs to. Lowercase, url-safe, stable forever once published.
 */
export const botKeySchema = z
  .string()
  .min(3)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/, 'must be lowercase letters, digits and dashes');

/** The pair as the exchange itself names it, e.g. BTCUSDT. */
export const botSymbolSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(3)
  .max(20)
  .regex(/^[A-Z0-9]+$/, 'must be letters and digits only, e.g. BTCUSDT');

/**
 * A number followed by one unit letter, e.g. 1m, 15m, 4h, 1D, 1W, 3M.
 * `m` (minute) and `M` (month) are deliberately case-sensitive - the only way
 * to tell them apart, same convention TradingView itself uses.
 */
export const botTimeframeSchema = z
  .string()
  .trim()
  .min(2)
  .max(10)
  .regex(/^[1-9][0-9]*(m|h|[dD]|[wW]|M)$/, 'must look like 1m, 15m, 4h, 1D or 1W');

/** A connection is live only when the user, the bot, and the link are all on. */
export const connectionStatusSchema = z.enum(['active', 'paused', 'disabled']);
export type ConnectionStatus = z.infer<typeof connectionStatusSchema>;

/**
 * How a bot trades (docs/engine.md, "Manual mode"): `auto` sends an order for every signal, `manual` waits for its owner's approval.
 * A connection with NO mode is never traded - the worker reads only `auto` (decision 5, 2026-11-22). The field is optional on purpose:
 * there is no default that could start a bot trading by itself.
 */
export const connectionModeSchema = z.enum(['auto', 'manual']);
export type ConnectionMode = z.infer<typeof connectionModeSchema>;

/** True while a connection may act on a signal: only `active` does. */
export const connectionIsLive = (status: ConnectionStatus): boolean => status === 'active';

/**
 * Why a connection is `paused` when its owner did not do it. Absent means the owner paused
 * it (or it was never paused). `strategy_deactivated`: an admin switched the strategy off
 * and the system stopped the bot - it stays stopped until the owner turns it on again.
 * `key_rejected`: the exchange refused the bot's key (docs/engine.md, "The account monitor"); it stays stopped through
 * the replacement of the key, and only its owner turns it on.
 */
export const connectionPauseReasonSchema = z.enum(['strategy_deactivated', 'key_rejected']);
export type ConnectionPauseReason = z.infer<typeof connectionPauseReasonSchema>;

/**
 * The only moves a USER may make on their own connection. `disabled` is set
 * only by the system (a bad key, no balance) and is never a chosen target -
 * reconnecting means fixing the problem and creating a fresh connection, not
 * flipping a switch back.
 */
export const USER_CONNECTION_STATUS_TRANSITIONS: Readonly<
  Record<ConnectionStatus, readonly ConnectionStatus[]>
> = {
  active: ['paused'],
  paused: ['active'],
  disabled: [],
};

/** Whether the OWNER may move a connection from one status to another (`USER_CONNECTION_STATUS_TRANSITIONS`). */
export const canTransitionConnectionStatus = (
  from: ConnectionStatus,
  to: ConnectionStatus,
): boolean => canTransition(USER_CONNECTION_STATUS_TRANSITIONS, from, to);
