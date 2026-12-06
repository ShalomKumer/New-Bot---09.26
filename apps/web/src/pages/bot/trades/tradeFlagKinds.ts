import type { OrderStatus } from '@app/shared';
import type { FlagKind } from '../../../dna/ui/feedback/Flag.js';

/**
 * The kind of flag each state of an order wears (rule 20 of docs/design.md): in order, to notice, a problem, or a quiet fact. An order that
 * waits, or whose outcome is not known, is a notice - never a problem, because nothing is known to have gone wrong with it. A `Record` over
 * the list: a state added to it fails the typecheck until it has a kind.
 */
export const TRADE_FLAG_KINDS: Readonly<Record<OrderStatus, FlagKind>> = {
  pending: 'quiet',
  submitted: 'quiet',
  held: 'notice',
  filled: 'ok',
  partially_filled: 'notice',
  rejected: 'problem',
  failed: 'problem',
  skipped: 'quiet',
  unconfirmed: 'notice',
};
