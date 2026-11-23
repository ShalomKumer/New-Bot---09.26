import { z } from 'zod';
import { exchangeIdSchema } from './exchange.js';
import { orderSideSchema } from './order.js';

/**
 * What a manual bot gets for a signal instead of an order, and what became of it (docs/engine.md, "Manual mode").
 *
 * `waiting` is the only state a person can still act on. Every other state is final:
 * - `approved`: the owner approved it, and an order was (or is about to be) made from it;
 * - `skipped`: the owner skipped it;
 * - `expired`: nobody decided before the cap (`PROPOSAL_EXPIRES_AFTER_MS`);
 * - `replaced`: a newer signal of the same side took its place;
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

/** For this long after the alert a proposal is approved with no warning. */
export const PROPOSAL_WARN_AFTER_MS = 30 * 60 * 1000;

/**
 * The most a proposal waits, counted from the alert. Between the warning and this it can still be approved, with a warning that the price may
 * have changed; a newer signal closes it sooner. The user's decision of 2026-11-22 and 2026-11-23: 24 hours.
 */
export const PROPOSAL_EXPIRES_AFTER_MS = 24 * 60 * 60 * 1000;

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
    /** After this moment it expires (ISO). */
    expiresAt: z.string(),
    /** When it was decided or closed (ISO), `null` while it waits. */
    decidedAt: z.string().nullable(),
  })
  .strict();
export type ProposalView = z.infer<typeof proposalViewSchema>;
