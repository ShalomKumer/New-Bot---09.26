import { describe, expect, it } from 'vitest';
import { renderLetter } from '../../../platform/mail/letter/render-letter.js';
import { keyRejectedEmail } from './key-rejected-letter.js';

const USER = { email: 'owner@example.com', displayName: 'דנה' };
const BOTS_URL = 'https://site.example/bots';
const AT = new Date('2026-12-02T09:30:00Z');

const render = (strategy = 'BTC יומי', label = 'חשבון משני') =>
  renderLetter(keyRejectedEmail(USER, strategy, label, BOTS_URL, AT), {
    webAppUrl: 'https://site.example',
  });

describe('keyRejectedEmail', () => {
  it('says in the subject which strategy the bot is on and that it was stopped for its key', () => {
    const mail = render();

    expect(mail.subject).toBe('הבוט על "BTC יומי" הופסק: הבורסה לא מקבלת את המפתח');
    expect(mail.to).toBe('owner@example.com');
  });

  it('tells what happened and what to do, with the bot’s name and the sub-account on the page and in the plain-text twin', () => {
    const mail = render();

    for (const body of [mail.html, mail.text]) {
      expect(body).toContain('BTC יומי');
      expect(body).toContain('חשבון משני');
      expect(body).toContain('החלפת מפתח');
      expect(body).toContain(BOTS_URL);
    }
    // The bot is never said to start by itself: the owner turns it on.
    expect(mail.text).toContain('הבוט לא יופעל מעצמו');
  });

  it('never says why the exchange refused: only the exchange knows', () => {
    const { text } = render();

    expect(text).toContain('ייתכן');
    expect(text).not.toMatch(/הרשאת משיכה|נחשף|נפרץ/);
  });

  it('has no Or: it is a decision about money, and the care of the sub-account is in its note', () => {
    const mail = render();

    expect(mail.html).not.toContain('cid:');
    expect(mail.images ?? []).toEqual([]);
    expect(mail.text).toContain('הבוט לא יופעל מעצמו');
  });

  it('keeps a name or a label that holds line breaks on one line, and never as markup', () => {
    const mail = render('BTC\n<b>יומי</b>', 'חשבון\r\nשני');

    expect(mail.subject).toBe('הבוט על "BTC <b>יומי</b>" הופסק: הבורסה לא מקבלת את המפתח');
    expect(mail.subject).not.toMatch(/[\r\n]/);
    expect(mail.html).not.toContain('<b>יומי</b>');
    expect(mail.html).toContain('&lt;b&gt;');
  });

  it('prints the moment in Israel time', () => {
    expect(render().text).toContain('שעון ישראל');
  });
});
