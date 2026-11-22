import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import type { WebhookAlert } from '@app/shared';
import { createTestEnv } from '../../test/helpers.js';
import { allowedWebhookIps, isAllowlistedIp, normalizeIp, subnetKeyOf } from './ip-allowlist.js';
import { secretsMatch, spendComparison } from './secret-check.js';
import { dedupeKeyOf, storedAlertOf } from './signal-writer.js';

const alert: WebhookAlert = {
  key: 'ichimoku-ada-usdt-4h',
  secret: 'a-secret-of-a-fair-length-123456',
  action: 'buy',
  ticker: 'ADAUSDT',
  price: '0.45120',
  time: '2026-11-22T10:00:05Z',
};

describe('secretsMatch', () => {
  it('matches the same secret and nothing else', () => {
    expect(secretsMatch('abc-secret-123', 'abc-secret-123')).toBe(true);
    expect(secretsMatch('abc-secret-123', 'abc-secret-124')).toBe(false);
    expect(secretsMatch('ABC-secret-123', 'abc-secret-123')).toBe(false);
  });

  it('compares secrets of different lengths without throwing', () => {
    expect(secretsMatch('short', 'a-much-longer-secret-than-that')).toBe(false);
    expect(secretsMatch('', 'x')).toBe(false);
  });

  it('spends a comparison for a key that does not exist without failing', () => {
    expect(() => spendComparison('whatever')).not.toThrow();
    expect(() => spendComparison('')).not.toThrow();
  });
});

describe('the allowlist of addresses', () => {
  it('writes an IPv4 address that arrived in IPv6 form as plain IPv4, in lower case', () => {
    expect(normalizeIp('::ffff:52.89.214.238')).toBe('52.89.214.238');
    expect(normalizeIp('::FFFF:52.89.214.238')).toBe('52.89.214.238');
    expect(normalizeIp('52.89.214.238')).toBe('52.89.214.238');
    expect(normalizeIp('2001:DB8::1')).toBe('2001:db8::1');
  });

  it('is empty when the variable is not set, and then nobody is on it', () => {
    const none = allowedWebhookIps(createTestEnv());
    expect(none.size).toBe(0);
    expect(isAllowlistedIp(none, '52.89.214.238')).toBe(false);
  });

  it('holds the addresses of the variable, and finds an address in either form', () => {
    const list = allowedWebhookIps(
      createTestEnv({ TRADINGVIEW_WEBHOOK_IPS: '52.89.214.238, 34.212.75.30' }),
    );
    expect(list.size).toBe(2);
    expect(isAllowlistedIp(list, '34.212.75.30')).toBe(true);
    expect(isAllowlistedIp(list, '::ffff:52.89.214.238')).toBe(true);
    expect(isAllowlistedIp(list, '52.89.214.239')).toBe(false);
    expect(isAllowlistedIp(list, undefined)).toBe(false);
  });
});

describe('the fingerprint and the stored alert', () => {
  const id = new Types.ObjectId();

  it('is the strategy, the action and the moment, the moment written one way', () => {
    expect(dedupeKeyOf(id, alert)).toBe(`${id.toString()}:buy:2026-11-22T10:00:05.000Z`);
    expect(dedupeKeyOf(id, { ...alert, time: '2026-11-22T10:00:05.000Z' })).toBe(
      dedupeKeyOf(id, alert),
    );
  });

  it('differs by strategy, by action and by moment', () => {
    const base = dedupeKeyOf(id, alert);
    expect(dedupeKeyOf(new Types.ObjectId(), alert)).not.toBe(base);
    expect(dedupeKeyOf(id, { ...alert, action: 'sell' })).not.toBe(base);
    expect(dedupeKeyOf(id, { ...alert, time: '2026-11-22T10:00:06Z' })).not.toBe(base);
  });

  it('keeps every field of the alert but the secret', () => {
    const stored = storedAlertOf(alert);
    expect(stored).toEqual({
      key: alert.key,
      action: alert.action,
      ticker: alert.ticker,
      price: alert.price,
      time: alert.time,
    });
    expect('secret' in stored).toBe(false);
  });
});

describe('subnetKeyOf', () => {
  it('keeps an IPv4 address as it is, also in IPv6 form', () => {
    expect(subnetKeyOf('198.51.100.7')).toBe('198.51.100.7');
    expect(subnetKeyOf('::ffff:198.51.100.7')).toBe('198.51.100.7');
  });

  it('counts every address of an IPv6 /64 network as one', () => {
    const a = subnetKeyOf('2001:db8:0:1::5');
    expect(subnetKeyOf('2001:db8:0:1:ffff:ffff:ffff:ffff')).toBe(a);
    expect(subnetKeyOf('2001:DB8:0:1:0:0:0:9')).toBe(a);
    expect(a).toBe('2001:0db8:0000:0001::/64');
  });

  it('tells two /64 networks apart', () => {
    expect(subnetKeyOf('2001:db8:0:1::5')).not.toBe(subnetKeyOf('2001:db8:0:2::5'));
    expect(subnetKeyOf('2001:db8:1::5')).not.toBe(subnetKeyOf('2001:db8:2::5'));
  });

  it('reads the compressed forms: the loopback, a leading and a trailing compression', () => {
    expect(subnetKeyOf('::1')).toBe('0000:0000:0000:0000::/64');
    expect(subnetKeyOf('2001:db8::')).toBe('2001:0db8:0000:0000::/64');
    expect(subnetKeyOf('fe80::1')).toBe('fe80:0000:0000:0000::/64');
  });

  it('has a key for a request with no address, and for text that is not one', () => {
    expect(subnetKeyOf(undefined)).toBe('unknown');
    expect(subnetKeyOf('not-an-ip')).toBe('not-an-ip');
  });
});
