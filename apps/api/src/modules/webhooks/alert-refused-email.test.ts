import { describe, expect, it } from 'vitest';
import { WEBHOOK_REFUSAL_REASONS } from '@app/shared';
import { renderLetter } from '../../platform/mail/letter/render-letter.js';
import {
  MAILED_REFUSAL_REASONS,
  alertRefusedEmail,
  isMailedReason,
} from './alert-refused-email.js';

const SITE = { webAppUrl: 'http://localhost:5173' };
const ADMIN = { email: 'admin@example.test', displayName: 'דנה' };
const AT = new Date('2026-11-22T10:00:00Z');
const URL = 'http://localhost:5173/admin/audit';

describe('alertRefusedEmail', () => {
  it('has words for exactly the reasons it is mailed for, and none for the others', () => {
    for (const reason of WEBHOOK_REFUSAL_REASONS) {
      const build = () => alertRefusedEmail(ADMIN, 'אסטרטגיה', reason, URL, AT);
      if (isMailedReason(reason)) expect(build).not.toThrow();
      else expect(build).toThrow(/No mail is written/);
    }
    expect([...MAILED_REFUSAL_REASONS].sort()).toEqual([
      'alert_in_future',
      'alert_too_old',
      'invalid_alert',
      'strategy_not_active',
      'symbol_mismatch',
      'wrong_secret',
    ]);
  });

  it.each(MAILED_REFUSAL_REASONS)('says why, in words, for %s', (reason) => {
    const letter = alertRefusedEmail(ADMIN, 'מומנטום ביטקוין', reason, URL, AT);

    const text = renderLetter(letter, SITE).text;
    expect(text).toContain(
      'התראה של האסטרטגיה "מומנטום ביטקוין" הגיעה לאתר ונדחתה, והאות לא נרשם.',
    );
    expect(text).toMatch(/הסיבה: .+\./);
    expect(text).toContain('האות לא נרשם, ולכן אף בוט של האסטרטגיה לא קיבל אותו ולא נשלחה פקודה.');
    // Never the English name of the reason, which is for the log.
    expect(text).not.toContain(reason);
  });

  it('is the letter of the operator: no Or, an outline button to the security log, the time it was refused', () => {
    const letter = alertRefusedEmail(ADMIN, 'אסטרטגיה', 'wrong_secret', URL, AT);

    expect(letter.or).toBeNull();
    expect(letter.action).toEqual({ label: 'לצפייה ביומן האבטחה', url: URL, kind: 'outline' });
    expect(letter.times).toEqual([{ kind: 'done', verb: 'נדחתה', at: AT }]);
    expect(letter.greet).toBe('דנה');
  });

  it('keeps a hostile strategy name on one line and out of markup', () => {
    const hostile = '<b>Evil</b>\r\nBcc: victim@example.com';

    const mail = renderLetter(alertRefusedEmail(ADMIN, hostile, 'wrong_secret', URL, AT), SITE);

    expect(mail.subject).not.toMatch(/[\r\n]/);
    expect(mail.html ?? '').not.toContain('<b>Evil');
    expect(mail.text.split('\n').filter((each) => each === '--')).toHaveLength(1);
  });

  it('never carries the secret or anything of the alert: the mail has no field for them', () => {
    const letter = alertRefusedEmail(ADMIN, 'אסטרטגיה', 'wrong_secret', URL, AT);

    const everything = JSON.stringify(letter);
    expect(everything).not.toMatch(/secret|price|ticker/i);
  });
});
