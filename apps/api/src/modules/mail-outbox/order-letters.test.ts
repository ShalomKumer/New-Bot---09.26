import { describe, expect, it } from 'vitest';
import { renderLetter } from '../../platform/mail/letter/render-letter.js';
import { ORDER_HELD_REASONS, ORDER_UNCONFIRMED_REASONS } from './outbox-kinds.js';
import {
  buyFailedNoFundsEmail,
  orderHeldEmail,
  orderUnconfirmedEmail,
  type OrderMailFacts,
} from './order-letters.js';

const SITE = { webAppUrl: 'http://localhost:5173' };
const AT = new Date('2026-12-03T10:00:00Z');
const USER = { email: 'dana@example.test', displayName: 'דנה' };
const BOT_URL = 'http://localhost:5173/bots/0123456789abcdef01234567';
const FACTS: OrderMailFacts = {
  strategyName: 'מומנטום ביטקוין',
  accountLabel: 'משני 7',
  symbol: 'BTCUSDT',
  side: 'buy',
};

describe('the mail of a buy that failed for lack of dollars', () => {
  const letter = buyFailedNoFundsEmail(USER, FACTS, BOT_URL, AT);
  const mail = renderLetter(letter, SITE);

  it('says that nothing was bought and the bot goes on, names the pair, the strategy and the sub-account, and links to the bot', () => {
    expect(mail.subject).toBe('הקנייה של הבוט על "מומנטום ביטקוין" לא בוצעה: אין מספיק דולרים');
    expect(mail.text).toContain('לא נקנה דבר, והבוט נשאר פועל.');
    expect(mail.text).toContain('BTCUSDT');
    expect(mail.text).toContain('משני 7');
    expect(mail.text).toContain(BOT_URL);
  });

  it('is said about money: an outline button, no Or, and the time is the one of the event', () => {
    expect(letter.action?.kind).toBe('outline');
    expect(letter.or).toBeNull();
    expect(mail.text).toContain('12:00');
  });

  it('turns a hostile strategy name or label into neither markup nor a second line', () => {
    const hostile = buyFailedNoFundsEmail(
      USER,
      { ...FACTS, strategyName: '<b>x</b>\r\nBcc: v@example.test', accountLabel: '<i>y</i>\n--' },
      BOT_URL,
      AT,
    );
    const rendered = renderLetter(hostile, SITE);

    expect(rendered.subject).not.toMatch(/[\r\n]/);
    expect(rendered.html).not.toContain('<b>x');
    expect(rendered.html).not.toContain('<i>y');
    expect(rendered.text.split('\n').filter((line) => line === '--')).toHaveLength(1);
  });
});

describe('the mail of an order that waits for its owner', () => {
  it.each(ORDER_HELD_REASONS)(
    'says the reason %s in words of ours, and that it is a market order that may fill at another price',
    (reason) => {
      const mail = renderLetter(orderHeldEmail(USER, FACTS, reason, BOT_URL, AT), SITE);

      expect(mail.subject).toBe('פקודה של הבוט על "מומנטום ביטקוין" מחכה להחלטה שלך');
      expect(mail.text).toContain('זו פקודת שוק');
      expect(mail.text).toContain('מחכה להחלטה שלך');
      expect(mail.text).toContain(BOT_URL);
    },
  );

  it('has different words for every reason, so the owner can tell them apart', () => {
    const words = ORDER_HELD_REASONS.map(
      (reason) => renderLetter(orderHeldEmail(USER, FACTS, reason, BOT_URL, AT), SITE).text,
    );

    expect(new Set(words).size).toBe(ORDER_HELD_REASONS.length);
  });

  it('says, for a key the exchange refused, that the bot stopped and that sending needs the key replaced and the bot turned on - never that it can be sent now', () => {
    const letter = orderHeldEmail(USER, FACTS, 'key_rejected', BOT_URL, AT);
    const mail = renderLetter(letter, SITE);

    expect(mail.text).toContain('הבורסה דחתה את המפתח של הבוט, ולכן הבוט נעצר.');
    // The request may have reached the exchange: the words say "not done", never "not sent".
    expect(mail.text).toContain('לא בוצעה, והיא מחכה להחלטה שלך.');
    expect(mail.text).not.toContain('לא נשלחה לבורסה');
    expect(mail.text).toContain('צריך להחליף את המפתח ולהפעיל את הבוט מחדש');
    expect(mail.text).toContain('לוותר עליה אפשר בכרטיס הבוט כבר עכשיו');
    expect(letter.preheader).not.toContain('אפשר לשלוח אותה');
    expect(mail.text).not.toContain('אפשר לשלוח את הפקודה או לוותר עליה');
  });

  it.each(['too_old', 'exchange_failures', 'owner_decides', 'unwatched'] as const)(
    'offers, for %s, to send it or give it up from the bot card at once',
    (reason) => {
      const letter = orderHeldEmail(USER, FACTS, reason, BOT_URL, AT);
      const mail = renderLetter(letter, SITE);

      expect(mail.text).toContain('אפשר לשלוח את הפקודה או לוותר עליה');
      expect(mail.text).not.toContain('להחליף את המפתח');
      expect(letter.preheader).toContain('אפשר לשלוח אותה או לוותר עליה');
    },
  );

  it('says a sell as a sell', () => {
    const mail = renderLetter(
      orderHeldEmail(USER, { ...FACTS, side: 'sell' }, 'too_old', BOT_URL, AT),
      SITE,
    );

    expect(mail.text).toContain('פקודת מכירה');
    expect(mail.text).not.toContain('פקודת קנייה');
  });
});

describe('the mail of an order that may have traded', () => {
  it.each(ORDER_UNCONFIRMED_REASONS)(
    'says with %s that nobody knows whether it was done, that it is not sent again, and links to the bot',
    (reason) => {
      const letter = orderUnconfirmedEmail(USER, FACTS, reason, BOT_URL, AT);
      const mail = renderLetter(letter, SITE);

      expect(mail.subject).toBe('פקודה של הבוט על "מומנטום ביטקוין" אולי בוצעה: כדאי לבדוק בבורסה');
      expect(mail.text).toContain('אנחנו לא יודעים אם היא בוצעה');
      expect(mail.text).toContain('כדי לא לקנות או למכור פעמיים, היא לא תישלח שוב.');
      expect(mail.text).toContain('BTCUSDT');
      expect(mail.text).toContain('משני 7');
      expect(mail.text).toContain(BOT_URL);
      // Said about money and positions: an outline button, no Or, and the time is the one of the event.
      expect(letter.action?.kind).toBe('outline');
      expect(letter.or).toBeNull();
      expect(mail.text).toContain('12:00');
    },
  );

  it('never says that nothing happened: a record of "no trade" would be a claim the site cannot back', () => {
    for (const reason of ORDER_UNCONFIRMED_REASONS) {
      const mail = renderLetter(orderUnconfirmedEmail(USER, FACTS, reason, BOT_URL, AT), SITE);

      expect(mail.text).not.toMatch(/לא בוצעה עסקה|לא נקנה דבר|לא נמכר דבר/);
    }
  });

  it('has different words for every reason, so the owner can tell them apart', () => {
    const words = ORDER_UNCONFIRMED_REASONS.map(
      (reason) => renderLetter(orderUnconfirmedEmail(USER, FACTS, reason, BOT_URL, AT), SITE).text,
    );

    expect(new Set(words).size).toBe(ORDER_UNCONFIRMED_REASONS.length);
  });

  it('says a sell as a sell', () => {
    const mail = renderLetter(
      orderUnconfirmedEmail(USER, { ...FACTS, side: 'sell' }, 'possible_trade', BOT_URL, AT),
      SITE,
    );

    expect(mail.text).toContain('פקודת מכירה');
    expect(mail.text).not.toContain('פקודת קנייה');
  });

  it('turns a hostile strategy name or label into neither markup nor a second line', () => {
    const hostile = orderUnconfirmedEmail(
      USER,
      { ...FACTS, strategyName: '<b>x</b>\r\nBcc: v@example.test', accountLabel: '<i>y</i>\n--' },
      'possible_trade',
      BOT_URL,
      AT,
    );
    const rendered = renderLetter(hostile, SITE);

    expect(rendered.subject).not.toMatch(/[\r\n]/);
    expect(rendered.html).not.toContain('<b>x');
    expect(rendered.html).not.toContain('<i>y');
  });
});
