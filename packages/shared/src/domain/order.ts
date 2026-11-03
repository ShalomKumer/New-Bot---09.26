import { z } from 'zod';

/** Which way an order trades: `buy` opens a position, `sell` closes it (long-only, like a signal). */
export const orderSideSchema = z.enum(['buy', 'sell']);
export type OrderSide = z.infer<typeof orderSideSchema>;

/** How an order is priced: at the market, or at a limit price. */
export const orderTypeSchema = z.enum(['market', 'limit']);
export type OrderType = z.infer<typeof orderTypeSchema>;

/** What happened to a single subscriber's order for a single signal. */
export const orderStatusSchema = z.enum([
  'pending',
  'submitted',
  'filled',
  'partially_filled',
  'rejected',
  'failed',
]);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

/**
 * How an exchange failure is classified. This drives whether we retry.
 * Only `transient` is ever retried.
 */
export const failureKindSchema = z.enum([
  'transient',
  'insufficient_balance',
  'invalid_credentials',
  'permission_denied',
  'symbol_unsupported',
  'duplicate_order',
  'unknown',
]);
export type FailureKind = z.infer<typeof failureKindSchema>;

/** True only for a failure worth trying again (`transient`); every other kind needs a person or a new signal. */
export const isRetryableFailure = (kind: FailureKind): boolean => kind === 'transient';
