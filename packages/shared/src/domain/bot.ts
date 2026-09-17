import { z } from 'zod';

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
 * The public identifier TradingView puts in its webhook payload to say which
 * bot a signal belongs to. Lowercase, url-safe, stable forever once published.
 */
export const botKeySchema = z
  .string()
  .min(3)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/, 'must be lowercase letters, digits and dashes');

/** A connection is live only when the user, the bot, and the link are all on. */
export const connectionStatusSchema = z.enum(['active', 'paused', 'disabled']);
export type ConnectionStatus = z.infer<typeof connectionStatusSchema>;

export const connectionIsLive = (status: ConnectionStatus): boolean => status === 'active';
