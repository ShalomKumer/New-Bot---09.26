import type { ExchangeId } from '@app/shared';
import type { Connection, ConnectionBot } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { describeError } from '../../api/messages.js';
import type { AccountFormValues } from '../../components/exchange-account/AccountForm.js';
import type { WizardStep } from '../../components/exchange-account/GuideWizard.js';
import { parseWizardStep } from '../../components/exchange-account/wizardStep.js';
import type { SwitchFailure } from './SwitchConfirm.js';

export type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'not-found' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly connection: Connection; readonly bot: ConnectionBot };

/** A key the exchange accepted, waiting for the user's confirmation. Held in memory only. */
export interface Checked {
  readonly exchange: ExchangeId;
  readonly values: AccountFormValues;
}

/** `?step=3` is a guide screen, `?step=connect` the key, `?step=confirm` the last look. */
export type Screen = WizardStep | 'confirm';

/**
 * The screen named by `?step=`: a guide screen, the key, the confirmation, or none when it names
 * nothing valid.
 */
export const parseStep = (raw: string | null): Screen | null =>
  raw === 'confirm' ? raw : parseWizardStep(raw);

/**
 * What the confirmation page shows for a failed move: the words, and whether the bot is waiting
 * for a signal to finish.
 */
export const failureOf = (error: unknown): SwitchFailure => ({
  message: describeError(error),
  waitingForSignal: error instanceof ApiError && error.code === 'SIGNAL_IN_PROGRESS',
});
