import { describe, expect, it } from 'vitest';
import { webhookAlertSchema } from '@app/shared';
import {
  SenderError,
  assertNotProduction,
  buildSenderAlert,
  parseSenderArgs,
  resolveWebhookUrl,
} from './signal-sender.js';

const SECRET = 'sender-test-secret-SENTINEL-0123456789';
const ARGS = [
  '--key',
  'ichimoku-ada-usdt-4h',
  '--action',
  'buy',
  '--ticker',
  'ADAUSDT',
  '--price',
  '0.45120',
];

describe('parseSenderArgs', () => {
  it('reads the options', () => {
    expect(parseSenderArgs(ARGS)).toEqual({
      key: 'ichimoku-ada-usdt-4h',
      action: 'buy',
      ticker: 'ADAUSDT',
      price: '0.45120',
      time: undefined,
      url: undefined,
    });
  });

  it('drops the bare "--" that pnpm may pass on, which would otherwise end the options', () => {
    expect(parseSenderArgs(['--', ...ARGS]).key).toBe('ichimoku-ada-usdt-4h');
  });

  it('refuses a missing option, an unknown one, and a stray word', () => {
    expect(() => parseSenderArgs([])).toThrow(SenderError);
    expect(() => parseSenderArgs(ARGS.slice(0, -2))).toThrow(SenderError);
    expect(() => parseSenderArgs([...ARGS, '--secret', SECRET])).toThrow(SenderError);
    expect(() => parseSenderArgs([...ARGS, 'extra'])).toThrow(SenderError);
  });

  it('has no option for the secret, so it cannot be typed into the shell history', () => {
    let message = '';
    try {
      parseSenderArgs([...ARGS, '--secret', SECRET]);
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }
    expect(message).not.toContain(SECRET);
    expect(message).toContain('SIGNAL_SECRET');
  });
});

describe('assertNotProduction', () => {
  it('refuses in production and nowhere else', () => {
    expect(() => assertNotProduction('production')).toThrow(SenderError);
    expect(() => assertNotProduction('development')).not.toThrow();
    expect(() => assertNotProduction('test')).not.toThrow();
    expect(() => assertNotProduction(undefined)).not.toThrow();
  });
});

describe('resolveWebhookUrl', () => {
  it('defaults to this machine on the usual port', () => {
    expect(resolveWebhookUrl(undefined, undefined)).toBe(
      'http://localhost:3000/api/webhooks/tradingview',
    );
    expect(resolveWebhookUrl(undefined, '4000')).toBe(
      'http://localhost:4000/api/webhooks/tradingview',
    );
  });

  it('accepts this machine under each of its names', () => {
    for (const url of [
      'http://localhost:3000/api/webhooks/tradingview',
      'http://127.0.0.1:3000/api/webhooks/tradingview',
      'http://[::1]:3000/api/webhooks/tradingview',
    ]) {
      expect(() => resolveWebhookUrl(url, undefined), url).not.toThrow();
    }
  });

  it('refuses any other host, https, and a host that only starts like this machine', () => {
    for (const url of [
      'http://example.com/api/webhooks/tradingview',
      'https://localhost:3000/api/webhooks/tradingview',
      'http://localhost.evil.example/api/webhooks/tradingview',
      'http://127.0.0.1.evil.example/',
      'http://localhost@evil.example/',
      'http://192.168.1.10:3000/',
      'ftp://localhost/',
      'not a url',
    ]) {
      expect(() => resolveWebhookUrl(url, undefined), url).toThrow(SenderError);
    }
  });
});

describe('buildSenderAlert', () => {
  const now = new Date('2026-11-22T10:00:05.000Z');

  it('builds an alert the route accepts, with the time of now when none is given', () => {
    const alert = buildSenderAlert(parseSenderArgs(ARGS), SECRET, now);
    expect(webhookAlertSchema.parse(alert)).toEqual(alert);
    expect(alert.time).toBe('2026-11-22T10:00:05.000Z');
    expect(alert.secret).toBe(SECRET);
  });

  it('refuses without a secret in the environment', () => {
    expect(() => buildSenderAlert(parseSenderArgs(ARGS), undefined, now)).toThrow(/SIGNAL_SECRET/);
    expect(() => buildSenderAlert(parseSenderArgs(ARGS), '', now)).toThrow(/SIGNAL_SECRET/);
  });

  it('names a field that does not fit, and never prints its value or the secret', () => {
    const options = parseSenderArgs(ARGS);
    let message = '';
    try {
      buildSenderAlert({ ...options, action: 'long', price: '-5' }, SECRET, now);
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }
    expect(message).toMatch(/action/);
    expect(message).toMatch(/price/);
    expect(message).not.toContain('long');
    expect(message).not.toContain(SECRET);
  });
});
