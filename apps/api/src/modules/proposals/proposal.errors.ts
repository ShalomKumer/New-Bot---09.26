import { AppError, ConflictError } from '../../platform/http/errors.js';

/** The proposal is not waiting any more: someone (the person in another tab, the worker, a newer signal) decided or closed it first. */
export const proposalNotWaiting = () =>
  new ConflictError('This proposal is not waiting any more', 'PROPOSAL_NOT_WAITING');

/** The cap of the proposal passed before the answer reached us: it can no longer be approved (the worker marks it expired). */
export const proposalExpired = () =>
  new ConflictError('This proposal has expired', 'PROPOSAL_EXPIRED');

/**
 * The bot can no longer trade the proposal: it was paused, its strategy was switched off, it became automatic or moved to another
 * account, its key was rejected, or the owner is leaving. The worker closes such a proposal on its own; until it has, an approval is refused here.
 */
export const proposalNotTradable = () =>
  new ConflictError('This bot cannot trade this proposal right now', 'PROPOSAL_NOT_TRADABLE');

/**
 * The decision could not be written in the security log first, so it was not made (`docs/engine.md`, "Manual mode"): an approval or a
 * skip that cannot be recorded does not happen, and the page says "not done, try again".
 */
export class ProposalNotRecordedError extends AppError {
  constructor() {
    super('The decision could not be recorded, so it was not made', 503, 'PROPOSAL_NOT_RECORDED');
  }
}
