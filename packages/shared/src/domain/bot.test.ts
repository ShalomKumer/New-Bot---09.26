import { describe, expect, it } from 'vitest';
import {
  botAcceptsSignals,
  botStatusSchema,
  botSymbolSchema,
  botTimeframeSchema,
  canTransitionBotStatus,
  canTransitionConnectionStatus,
  connectionIsLive,
  connectionModeSchema,
  connectionStatusSchema,
} from './bot.js';

describe('connectionModeSchema', () => {
  it('has the two modes of a bot, and no third one that could trade by accident', () => {
    expect(connectionModeSchema.options).toEqual(['auto', 'manual']);
    expect(connectionModeSchema.safeParse('automatic').success).toBe(false);
    expect(connectionModeSchema.safeParse('').success).toBe(false);
  });
});

describe('botAcceptsSignals', () => {
  it('only an active bot accepts signals', () => {
    expect(botAcceptsSignals('active')).toBe(true);
    expect(botAcceptsSignals('draft')).toBe(false);
    expect(botAcceptsSignals('paused')).toBe(false);
    expect(botAcceptsSignals('retired')).toBe(false);
  });
});

describe('canTransitionBotStatus', () => {
  it('allows the documented lifecycle moves', () => {
    expect(canTransitionBotStatus('draft', 'active')).toBe(true);
    expect(canTransitionBotStatus('active', 'paused')).toBe(true);
    expect(canTransitionBotStatus('paused', 'active')).toBe(true);
    expect(canTransitionBotStatus('active', 'retired')).toBe(true);
    expect(canTransitionBotStatus('paused', 'retired')).toBe(true);
    expect(canTransitionBotStatus('draft', 'retired')).toBe(true);
  });

  it('never allows a retired bot to move again', () => {
    for (const target of botStatusSchema.options) {
      expect(canTransitionBotStatus('retired', target)).toBe(false);
    }
  });

  it('rejects skipping draft straight to paused', () => {
    expect(canTransitionBotStatus('draft', 'paused')).toBe(false);
  });

  it('rejects a no-op transition to the same status', () => {
    for (const status of botStatusSchema.options) {
      expect(canTransitionBotStatus(status, status)).toBe(false);
    }
  });
});

describe('botSymbolSchema', () => {
  it('trims and uppercases a plain pair', () => {
    expect(botSymbolSchema.parse(' btcusdt ')).toBe('BTCUSDT');
  });

  it('rejects a pair with punctuation', () => {
    expect(botSymbolSchema.safeParse('BTC-USDT').success).toBe(false);
  });

  it('rejects a symbol under 3 characters', () => {
    expect(botSymbolSchema.safeParse('BT').success).toBe(false);
  });
});

describe('botTimeframeSchema', () => {
  it.each(['1m', '15m', '4h', '1D', '1W', '3M'])('accepts %s', (value) => {
    expect(botTimeframeSchema.parse(value)).toBe(value);
  });

  it.each(['', '1', 'm', '0m', 'daily'])('rejects %s', (value) => {
    expect(botTimeframeSchema.safeParse(value).success).toBe(false);
  });
});

describe('connectionIsLive', () => {
  it('only an active connection is live', () => {
    expect(connectionIsLive('active')).toBe(true);
    expect(connectionIsLive('paused')).toBe(false);
    expect(connectionIsLive('disabled')).toBe(false);
  });
});

describe('canTransitionConnectionStatus', () => {
  it('lets the user toggle between active and paused', () => {
    expect(canTransitionConnectionStatus('active', 'paused')).toBe(true);
    expect(canTransitionConnectionStatus('paused', 'active')).toBe(true);
  });

  it('never lets the user set or leave "disabled" - the system owns that state', () => {
    for (const target of connectionStatusSchema.options) {
      expect(canTransitionConnectionStatus('disabled', target)).toBe(false);
    }
    expect(canTransitionConnectionStatus('active', 'disabled')).toBe(false);
    expect(canTransitionConnectionStatus('paused', 'disabled')).toBe(false);
  });
});
