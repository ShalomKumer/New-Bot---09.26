import type { WebhookRefusalReason } from '@app/shared';
import { AppError } from '../../platform/http/errors.js';
import { REFUSED_CODE, REFUSED_MESSAGE } from './webhook.constants.js';

/** The existing strategy a refusal is about, when it is about one. */
export interface NamedStrategy {
  readonly key: string;
  /** Set only when the strategy was found by its key; the key alone is what the sender claimed. */
  readonly id?: string;
}

/**
 * An alert the webhook refused. Every refusal answers the same way (one status, one code, one message), so a caller
 * cannot tell an unknown key from a wrong secret; the reason is for the security log and the operator only.
 */
export class WebhookRefusal extends AppError {
  readonly reason: WebhookRefusalReason;
  readonly strategy: NamedStrategy | undefined;

  constructor(reason: WebhookRefusalReason, strategy?: NamedStrategy) {
    super(REFUSED_MESSAGE, 400, REFUSED_CODE);
    this.reason = reason;
    this.strategy = strategy;
  }
}
