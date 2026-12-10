import type { ExchangeId, ExchangeNetwork } from '@app/shared';
import type { OpsLoop } from '../ops.constants.js';

/** The kinds of problem the monitoring knows (docs/deploy.md, "Monitoring"). */
export const PROBLEM_KINDS = [
  'loop_silent',
  'signals_stuck',
  'mails_given_up',
  'market_down',
  'admin_looks_heavy',
] as const;
export type ProblemKind = (typeof PROBLEM_KINDS)[number];

/** One thing that is wrong. It names loops, markets and counts: never a person (the heavy looks name no admin either). */
export type Problem =
  | { readonly kind: 'loop_silent'; readonly loop: OpsLoop }
  | { readonly kind: 'signals_stuck'; readonly count: number }
  | { readonly kind: 'mails_given_up'; readonly count: number }
  | { readonly kind: 'admin_looks_heavy'; readonly count: number }
  | {
      readonly kind: 'market_down';
      readonly exchange: ExchangeId;
      readonly network: ExchangeNetwork;
    };

/** What one look found: what is wrong, and the keys it cannot yet judge (their state is left as it was). */
export interface Observation {
  readonly found: readonly Problem[];
  readonly unsure: readonly string[];
}

/** The name under which one problem is stored: one row for each, however often it comes and goes. */
export const problemKeyOf = (problem: Problem): string => {
  switch (problem.kind) {
    case 'loop_silent':
      return `${problem.kind}:${problem.loop}`;
    case 'market_down':
      return `${problem.kind}:${problem.exchange}:${problem.network}`;
    default:
      return problem.kind;
  }
};
