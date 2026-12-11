import {
  accountDeletedEmail,
  deleteAccountEmail,
} from '../modules/account/delete-account/delete-account-email.js';
import { dataExportEmail } from '../modules/account/data-export/data-export-email.js';
import {
  emailChangeConfirmEmail,
  emailChangedEmail,
  emailChangeUndoneEmail,
} from '../modules/account/email-change/email-change-emails.js';
import { addressClaimEmail } from '../modules/auth/address-claim/address-claim-email.js';
import type { PublicUser } from '../modules/auth/auth.types.js';
import { verificationEmail } from '../modules/auth/email-verification/email-verification-email.js';
import { passwordAddedEmail } from '../modules/auth/password/password-added-email.js';
import { passwordChangedEmail } from '../modules/auth/password/password-changed-email.js';
import {
  googleOnlyEmail,
  resetEmail,
} from '../modules/auth/password-reset/password-reset-emails.js';
import {
  backupCodesRenewedEmail,
  backupCodeUsedEmail,
} from '../modules/auth/two-factor/backup-codes-email.js';
import { twoFactorChangedEmail } from '../modules/auth/two-factor/two-factor-changed-email.js';
import {
  strategyDeactivatedEmail,
  strategyReactivatedEmail,
} from '../modules/bots/bot-notifier-emails.js';
import { keyRejectedEmail } from '../modules/engine/account-monitor/key-rejected-letter.js';
import {
  buyFailedNoFundsEmail,
  orderHeldEmail,
  orderUnconfirmedEmail,
} from '../modules/mail-outbox/order-letters.js';
import { contactWaitingEmail } from '../modules/contact/notify/contact-waiting-letter.js';
import { alertRefusedEmail } from '../modules/webhooks/alert-refused-email.js';
import { problemEndedLetter, problemStartedLetter } from '../modules/ops/notify/problem-letters.js';
import type { Letter, OrFace } from '../platform/mail/letter/letter.types.js';

/** One mail of the site, built with example data, and what `docs/design/emails.md`'s table says it must be. */
export interface CatalogEntry {
  /** The row of the table. */
  readonly row: number;
  readonly name: string;
  readonly letter: Letter;
  readonly or: OrFace | null;
  readonly button: 'primary' | 'outline' | null;
  /** The mail carries a single-use link, so it says until when the link works. */
  readonly linkDies: boolean;
}

/** The names and texts a person or an operator typed, as the mails meet them. */
export interface CatalogPeople {
  readonly name: string;
  readonly newAddress: string;
  readonly oldAddress: string;
  readonly strategy: string;
}

export const ORDINARY: CatalogPeople = {
  name: 'דנה',
  newAddress: 'dana.new@example.test',
  oldAddress: 'dana@example.test',
  strategy: 'מומנטום ביטקוין 4 שעות',
};

/** The site of the tests, as `createTestEnv` has it. */
export const CATALOG_SITE = 'http://localhost:5173';

const AT = new Date('2026-11-02T12:32:00Z');
const HOUR_LATER = new Date('2026-11-02T13:32:00Z');
const DAY_LATER = new Date('2026-11-03T12:32:00Z');
const WEEK_LATER = new Date('2026-11-09T12:32:00Z');

/** The twenty-seven mails the site sends, in the order of the table, for the given people. */
export const everyLetter = (people: CatalogPeople = ORDINARY): readonly CatalogEntry[] => {
  const to = { email: people.oldAddress, displayName: people.name };
  const user: PublicUser = {
    id: '0123456789abcdef01234567',
    email: people.oldAddress,
    displayName: people.name,
    role: 'user',
    status: 'active',
    emailVerified: false,
    twoFactorEnabled: false,
    hideAmounts: false,
    legalPending: [],
    createdAt: AT,
  };
  const link = (path: string): string => `${CATALOG_SITE}${path}`;
  return [
    {
      row: 1,
      name: 'verify the address',
      letter: verificationEmail(user, link('/verify-email?token=t1'), DAY_LATER),
      or: 'happy',
      button: 'primary',
      linkDies: true,
    },
    {
      row: 2,
      name: 'reset the password',
      letter: resetEmail(to, link('/reset-password#token=t2'), HOUR_LATER),
      or: 'calm',
      button: 'primary',
      linkDies: true,
    },
    {
      row: 3,
      name: 'sign in with Google',
      letter: googleOnlyEmail(to, link('/login'), AT),
      or: 'calm',
      button: 'primary',
      linkDies: false,
    },
    {
      row: 4,
      name: 'open an account at this address',
      letter: addressClaimEmail(people.oldAddress, link('/claim-address#token=t4'), 60, HOUR_LATER),
      or: 'calm',
      button: 'primary',
      linkDies: true,
    },
    {
      row: 5,
      name: 'confirm the new address',
      letter: emailChangeConfirmEmail(
        people.newAddress,
        link('/account/confirm-email?token=t5'),
        60,
        HOUR_LATER,
      ),
      or: 'calm',
      button: 'primary',
      linkDies: true,
    },
    {
      row: 6,
      name: 'the address was changed',
      letter: emailChangedEmail(
        to,
        people.newAddress,
        link('/undo-email-change#token=t6'),
        7,
        AT,
        WEEK_LATER,
      ),
      or: 'calm',
      button: 'outline',
      linkDies: true,
    },
    {
      row: 7,
      name: 'the change was undone',
      letter: emailChangeUndoneEmail(
        { email: people.newAddress, displayName: people.name },
        people.oldAddress,
        AT,
      ),
      or: 'calm',
      button: null,
      linkDies: false,
    },
    {
      row: 8,
      name: 'the password was changed',
      letter: passwordChangedEmail(to, AT),
      or: 'calm',
      button: 'outline',
      linkDies: false,
    },
    {
      row: 9,
      name: 'a password was added',
      letter: passwordAddedEmail(to, AT),
      or: 'calm',
      button: 'outline',
      linkDies: false,
    },
    {
      row: 10,
      name: 'two-factor setup started',
      letter: twoFactorChangedEmail(to, 'setup', AT),
      or: 'calm',
      button: null,
      linkDies: false,
    },
    {
      row: 11,
      name: 'two-factor turned on',
      letter: twoFactorChangedEmail(to, 'enabled', AT),
      or: 'calm',
      button: null,
      linkDies: false,
    },
    {
      row: 12,
      name: 'two-factor turned off',
      letter: twoFactorChangedEmail(to, 'disabled', AT),
      or: 'calm',
      button: 'outline',
      linkDies: false,
    },
    {
      row: 13,
      name: 'a backup code was used',
      letter: backupCodeUsedEmail(to, 7, AT),
      or: 'calm',
      button: null,
      linkDies: false,
    },
    {
      row: 14,
      name: 'a new set of backup codes',
      letter: backupCodesRenewedEmail(to, AT),
      or: 'calm',
      button: null,
      linkDies: false,
    },
    {
      row: 15,
      name: "a copy of one's data",
      letter: dataExportEmail(people.oldAddress, link('/account/export?token=t15'), 60, HOUR_LATER),
      or: null,
      button: 'primary',
      linkDies: true,
    },
    {
      row: 16,
      name: 'confirm the deletion',
      letter: deleteAccountEmail(
        people.oldAddress,
        link('/account/delete?token=t16'),
        60,
        HOUR_LATER,
      ),
      or: null,
      button: 'outline',
      linkDies: true,
    },
    {
      row: 17,
      name: 'the account was deleted',
      letter: accountDeletedEmail(people.oldAddress, AT),
      or: null,
      button: null,
      linkDies: false,
    },
    {
      row: 18,
      name: 'a strategy was switched off',
      letter: strategyDeactivatedEmail(to, people.strategy, link('/bots'), AT),
      or: null,
      button: 'outline',
      linkDies: false,
    },
    {
      row: 19,
      name: 'a strategy is back',
      letter: strategyReactivatedEmail(to, people.strategy, link('/bots'), AT),
      or: null,
      button: 'outline',
      linkDies: false,
    },
    {
      row: 20,
      name: 'an alert for a strategy was refused',
      letter: alertRefusedEmail(to, people.strategy, 'wrong_secret', link('/admin/audit'), AT),
      or: null,
      button: 'outline',
      linkDies: false,
    },
    {
      row: 21,
      name: 'a bot was stopped because the exchange refused its key',
      letter: keyRejectedEmail(to, people.strategy, 'חשבון משני', link('/bots'), AT),
      or: null,
      button: 'outline',
      linkDies: false,
    },
    {
      row: 22,
      name: 'a buy failed for lack of dollars',
      letter: buyFailedNoFundsEmail(
        to,
        {
          strategyName: people.strategy,
          accountLabel: 'חשבון משני',
          symbol: 'BTCUSDT',
          side: 'buy',
        },
        link('/bots/0123456789abcdef01234567'),
        AT,
      ),
      or: null,
      button: 'outline',
      linkDies: false,
    },
    {
      row: 23,
      name: 'an order waits for its owner',
      letter: orderHeldEmail(
        to,
        {
          strategyName: people.strategy,
          accountLabel: 'חשבון משני',
          symbol: 'BTCUSDT',
          side: 'buy',
        },
        'too_old',
        link('/bots/0123456789abcdef01234567'),
        AT,
      ),
      or: null,
      button: 'outline',
      linkDies: false,
    },
    {
      row: 24,
      name: 'an order may have traded and is not sent again',
      letter: orderUnconfirmedEmail(
        to,
        {
          strategyName: people.strategy,
          accountLabel: 'חשבון משני',
          symbol: 'BTCUSDT',
          side: 'buy',
        },
        'possible_trade',
        link('/bots/0123456789abcdef01234567'),
        AT,
      ),
      or: null,
      button: 'outline',
      linkDies: false,
    },
    {
      row: 25,
      name: 'the monitoring found a problem',
      letter: problemStartedLetter(
        { email: to.email, displayName: to.displayName },
        { kind: 'loop_silent', loop: 'engine' },
        AT,
      ),
      or: null,
      button: null,
      linkDies: false,
    },
    {
      row: 26,
      name: 'the problem is over',
      letter: problemEndedLetter(
        { email: to.email, displayName: to.displayName },
        { kind: 'loop_silent', loop: 'engine' },
        AT,
      ),
      or: 'calm',
      button: null,
      linkDies: false,
    },
    {
      row: 27,
      name: 'something waits in the inbox',
      letter: contactWaitingEmail(to, link('/admin/messages'), AT),
      or: null,
      button: 'primary',
      linkDies: false,
    },
  ];
};
