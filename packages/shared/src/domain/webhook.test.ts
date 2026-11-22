import { describe, expect, it } from 'vitest';
import {
  ALERT_MAX_AGE_MS,
  ALERT_MAX_AHEAD_MS,
  ALERT_PLACEHOLDERS,
  WEBHOOK_REFUSAL_REASONS,
  alertPriceSchema,
  buildAlertMessage,
  checkAlertFreshness,
  webhookAlertSchema,
} from './webhook.js';

const SECRET = 'k3J9xQ2mZ8vB1nL5pR7tY4wA6cE0dFgH-_uIoSjXq9M';
const KEY = 'ichimoku-ada-usdt-4h';

const filled = {
  key: KEY,
  secret: SECRET,
  action: 'buy',
  ticker: 'ADAUSDT',
  price: '0.45120',
  time: '2026-11-22T10:00:05Z',
};

describe('webhookAlertSchema', () => {
  it('accepts a complete alert', () => {
    expect(webhookAlertSchema.parse(filled)).toEqual(filled);
  });

  it('refuses a field it does not know (strict)', () => {
    expect(() => webhookAlertSchema.parse({ ...filled, size: '100' })).toThrow();
  });

  it('refuses a missing field, one by one', () => {
    for (const field of Object.keys(filled)) {
      const { [field]: _removed, ...rest } = filled as Record<string, string>;
      expect(() => webhookAlertSchema.parse(rest), field).toThrow();
    }
  });

  it('refuses a placeholder TradingView did not fill in', () => {
    // An indicator's alert has no `{{strategy.order.action}}`: it arrives as the raw text.
    for (const field of ['action', 'ticker', 'price', 'time'] as const) {
      expect(() =>
        webhookAlertSchema.parse({ ...filled, [field]: ALERT_PLACEHOLDERS[field] }),
      ).toThrow();
    }
  });

  it('takes the action as buy or sell only, in lower case', () => {
    expect(() => webhookAlertSchema.parse({ ...filled, action: 'BUY' })).toThrow();
    expect(() => webhookAlertSchema.parse({ ...filled, action: 'long' })).toThrow();
    expect(() => webhookAlertSchema.parse({ ...filled, action: '' })).toThrow();
    expect(webhookAlertSchema.parse({ ...filled, action: 'sell' }).action).toBe('sell');
  });

  it('refuses values that are not strings, so nothing is coerced', () => {
    expect(() => webhookAlertSchema.parse({ ...filled, price: 0.4512 })).toThrow();
    expect(() => webhookAlertSchema.parse({ ...filled, key: ['a', 'b'] })).toThrow();
    expect(() => webhookAlertSchema.parse({ ...filled, secret: { $ne: '' } })).toThrow();
  });

  it('refuses a key that is not a strategy key, and a secret that is too short or too long', () => {
    expect(() => webhookAlertSchema.parse({ ...filled, key: 'Has Space' })).toThrow();
    expect(() => webhookAlertSchema.parse({ ...filled, secret: 'short' })).toThrow();
    expect(() => webhookAlertSchema.parse({ ...filled, secret: 'x'.repeat(129) })).toThrow();
  });
});

describe('alertPriceSchema', () => {
  it('accepts a plain decimal above zero, and keeps it a string', () => {
    for (const price of ['1', '0.00001234', '45000.5', '0.45120', '100000']) {
      expect(alertPriceSchema.parse(price)).toBe(price);
    }
  });

  it('refuses zero, a sign, an exponent, a space, a separator and an empty value', () => {
    for (const price of [
      '0',
      '0.0',
      '-1',
      '+1',
      '1e5',
      '1E-7',
      ' 1',
      '1 ',
      '1,5',
      '.5',
      '1.',
      '',
    ]) {
      expect(() => alertPriceSchema.parse(price), price).toThrow();
    }
  });
});

describe('the time of an alert', () => {
  it('takes UTC with a Z, and nothing else', () => {
    expect(
      webhookAlertSchema.safeParse({ ...filled, time: '2026-11-22T10:00:05.123Z' }).success,
    ).toBe(true);
    for (const time of [
      '2026-11-22',
      '2026-11-22T10:00:05',
      '2026-11-22T10:00:05+02:00',
      'now',
      '',
    ]) {
      expect(webhookAlertSchema.safeParse({ ...filled, time }).success, time).toBe(false);
    }
  });
});

describe('checkAlertFreshness', () => {
  const now = new Date('2026-11-22T10:00:00Z');
  const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);

  it('accepts an alert from now, and from within the window on either side', () => {
    expect(checkAlertFreshness(now, now)).toBe('ok');
    expect(checkAlertFreshness(at(-ALERT_MAX_AGE_MS), now)).toBe('ok');
    expect(checkAlertFreshness(at(ALERT_MAX_AHEAD_MS), now)).toBe('ok');
  });

  it('refuses one a millisecond past either limit', () => {
    expect(checkAlertFreshness(at(-ALERT_MAX_AGE_MS - 1), now)).toBe('alert_too_old');
    expect(checkAlertFreshness(at(ALERT_MAX_AHEAD_MS + 1), now)).toBe('alert_in_future');
  });

  it('never calls an unreadable time fresh', () => {
    expect(checkAlertFreshness(new Date('not a date'), now)).toBe('alert_too_old');
    expect(checkAlertFreshness(now, new Date(Number.NaN))).toBe('alert_too_old');
  });

  it('keeps the window as decided: 5 minutes back, 1 minute ahead', () => {
    expect(ALERT_MAX_AGE_MS).toBe(5 * 60_000);
    expect(ALERT_MAX_AHEAD_MS).toBe(60_000);
  });
});

describe('buildAlertMessage', () => {
  /** What TradingView does: every placeholder becomes the value of that moment. */
  const fill = (message: string): unknown =>
    JSON.parse(
      message
        .replace(ALERT_PLACEHOLDERS.action, 'sell')
        .replace(ALERT_PLACEHOLDERS.ticker, 'ADAUSDT')
        .replace(ALERT_PLACEHOLDERS.price, '0.45120')
        .replace(ALERT_PLACEHOLDERS.time, '2026-11-22T10:00:05Z'),
    );

  it('is valid JSON as it is shown, so TradingView sends it as application/json', () => {
    expect(() => JSON.parse(buildAlertMessage(KEY, SECRET))).not.toThrow();
  });

  it('is accepted by the route once the placeholders are filled in', () => {
    const parsed = webhookAlertSchema.parse(fill(buildAlertMessage(KEY, SECRET)));
    expect(parsed).toEqual({ ...filled, action: 'sell' });
  });

  it('holds exactly the fields of the schema: none missing, none extra', () => {
    const shown = Object.keys(JSON.parse(buildAlertMessage(KEY, SECRET)) as object).sort();
    expect(shown).toEqual(Object.keys(webhookAlertSchema.shape).sort());
  });

  it('carries the strategy key and secret it was given, and no placeholder for them', () => {
    const shown = JSON.parse(buildAlertMessage(KEY, SECRET)) as Record<string, string>;
    expect(shown['key']).toBe(KEY);
    expect(shown['secret']).toBe(SECRET);
  });
});

describe('WEBHOOK_REFUSAL_REASONS', () => {
  it('has no reason twice', () => {
    expect(new Set(WEBHOOK_REFUSAL_REASONS).size).toBe(WEBHOOK_REFUSAL_REASONS.length);
  });
});
