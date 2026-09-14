import { z } from 'zod';

/** Long-only for now: a signal either opens (buy) or closes (sell) a position. */
export const signalActionSchema = z.enum(['buy', 'sell']);
export type SignalAction = z.infer<typeof signalActionSchema>;

/**
 * Lifecycle of an inbound signal.
 * `pending` -> `processing` -> `completed` | `failed`
 * `failed` is terminal only after the retry budget is exhausted.
 */
export const signalStatusSchema = z.enum(['pending', 'processing', 'completed', 'failed']);
export type SignalStatus = z.infer<typeof signalStatusSchema>;

export const isTerminalSignalStatus = (status: SignalStatus): boolean =>
  status === 'completed' || status === 'failed';
