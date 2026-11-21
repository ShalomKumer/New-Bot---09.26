import { describe, expect, it } from 'vitest';
import { createMemoryMailer } from '../mailer.js';
import { createLetterMailer } from './letter-mailer.js';
import type { Letter } from './letter.types.js';
import { LetterLinkError } from './render-letter.js';
import { line } from './runs.js';

const notice: Letter = {
  to: 'dana@example.test',
  subject: 'הסיסמה שלך שונתה',
  preheader: 'כל ההתחברויות הקודמות נותקו.',
  heading: 'הסיסמה של החשבון שונתה',
  greet: 'דנה',
  lines: [line('הסיסמה של החשבון שלך שונתה הרגע.')],
  times: [{ kind: 'done', verb: 'בוצע', at: new Date('2026-11-02T12:32:00Z') }],
  reason: 'קיבלת את ההודעה כי זו כתובת החשבון שלך.',
  or: 'calm',
};

describe('createLetterMailer', () => {
  it('puts the mail in the letter and hands it to the provider', async () => {
    const provider = createMemoryMailer();
    await createLetterMailer({ mailer: provider, webAppUrl: 'http://localhost:5173' }).send(notice);

    expect(provider.sent).toHaveLength(1);
    const [sent] = provider.sent;
    expect(sent?.to).toBe('dana@example.test');
    expect(sent?.subject).toBe('הסיסמה שלך שונתה');
    expect(sent?.text).toContain('בוצע ב-2 בנובמבר 2026, 14:32 (שעון ישראל)');
    expect(sent?.html).toContain('<html lang="he" dir="rtl">');
    expect(sent?.images?.[0]?.cid).toBe('or-calm');
  });

  it('rejects - and sends nothing - when the mail would link off the site', async () => {
    const provider = createMemoryMailer();
    const letters = createLetterMailer({ mailer: provider, webAppUrl: 'http://localhost:5173' });
    const sending = letters.send({
      ...notice,
      action: { label: 'x', url: 'https://evil.example/', kind: 'primary' },
    });

    await expect(sending).rejects.toBeInstanceOf(LetterLinkError);
    expect(provider.sent).toHaveLength(0);
  });

  it("passes on the provider's failure", async () => {
    const provider = createMemoryMailer();
    provider.failWith(new Error('provider down'));
    await expect(
      createLetterMailer({ mailer: provider, webAppUrl: 'http://localhost:5173' }).send(notice),
    ).rejects.toThrow('provider down');
  });
});
