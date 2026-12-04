import { z } from 'zod';
import { exchangeIdSchema } from './exchange.js';
import {
  failureKindSchema,
  orderSideSchema,
  orderSkipReasonSchema,
  orderStatusSchema,
} from './order.js';

/**
 * What a manual bot gets for a signal instead of an order, and what became of it (docs/engine.md, "Manual mode").
 *
 * `waiting` is the only state a person can still act on. Every other state is final:
 * - `approved`: the owner approved it, and an order was (or is about to be) made from it;
 * - `skipped`: the owner skipped it;
 * - `expired`: nobody decided before the old cap of 24 hours. Nothing makes it now - a proposal never expires by time (docs/engine.md, ADR-11) -
 *   and the state stays only for the rows that were made before that;
 * - `replaced`: a newer signal took its place: one of the same side or, for a bot that may still hold the coin, a sell that closed an unapproved buy;
 * - `cancelled_out`: a signal of the other side arrived, and the two cancel each other (neither is traded);
 * - `cancelled`: the bot can no longer trade it (paused, the strategy switched off, moved to another account, made automatic, or the owner leaving).
 */
export const proposalStateSchema = z.enum([
  'waiting',
  'approved',
  'skipped',
  'expired',
  'replaced',
  'cancelled_out',
  'cancelled',
]);
export type ProposalState = z.infer<typeof proposalStateSchema>;

/**
 * For this long after the alert a proposal is approved with no warning. After it the proposal still waits - it has no time limit, only a
 * decision, a signal or a change of the bot closes it (ADR-11) - and carries the warning that the price may have changed.
 */
export const PROPOSAL_WARN_AFTER_MS = 30 * 60 * 1000;

/**
 * How a waiting proposal reads right now. The SERVER says it (a device's clock is not asked): `fresh` until the warning time, then
 * `price_may_have_changed`.
 */
export const proposalPhaseSchema = z.enum(['fresh', 'price_may_have_changed']);
export type ProposalPhase = z.infer<typeof proposalPhaseSchema>;

/** The phase of a proposal at a moment: `null` once it is no longer waiting, because there is nothing left to warn about. */
export const proposalPhaseOf = (
  proposal: { readonly state: ProposalState; readonly warnAt: Date },
  now: Date,
): ProposalPhase | null => {
  if (proposal.state !== 'waiting') return null;
  return now.getTime() >= proposal.warnAt.getTime() ? 'price_may_have_changed' : 'fresh';
};

/**
 * One proposal as the person sees it: an allowlist. There is no size (an order is always the whole balance), no raw alert, and no
 * account key; the price is the alert's own, a decimal string, and the fill may differ.
 */
export const proposalViewSchema = z
  .object({
    id: z.string(),
    /** The bot it is for. */
    connectionId: z.string(),
    side: orderSideSchema,
    symbol: z.string(),
    exchange: exchangeIdSchema,
    /** The alert's price as it was written. */
    price: z.string(),
    state: proposalStateSchema,
    /** `null` once it is not waiting. */
    phase: proposalPhaseSchema.nullable(),
    /** When the alert came (ISO). */
    signalReceivedAt: z.string(),
    /** From this moment on the proposal carries the price warning (ISO). */
    warnAt: z.string(),
    /** When it was decided or closed (ISO), `null` while it waits. */
    decidedAt: z.string().nullable(),
  })
  .strict();
export type ProposalView = z.infer<typeof proposalViewSchema>;

/**
 * What became of the order made from an approval, as the person may see it: three closed words and nothing else. Never the exchange's text, an
 * amount, an id or the exchange's answer (S4): the page puts these words into Hebrew itself.
 */
export const proposalOrderViewSchema = z
  .object({
    status: orderStatusSchema,
    /** Only with the status `skipped`. */
    skipReason: orderSkipReasonSchema.nullable(),
    /** Only with a failure the exchange or the account caused. */
    failureKind: failureKindSchema.nullable(),
  })
  .strict();
export type ProposalOrderView = z.infer<typeof proposalOrderViewSchema>;

/**
 * The last decision about a bot's proposals (anything but `waiting`) with what became of its order. `order` is `null` unless the proposal
 * was approved, and also while an approval's order has not been written yet (the worker writes it): the page says that in its own words.
 */
export const lastProposalViewSchema = z
  .object({
    ...proposalViewSchema.shape,
    order: proposalOrderViewSchema.nullable(),
  })
  .strict();
export type LastProposalView = z.infer<typeof lastProposalViewSchema>;
