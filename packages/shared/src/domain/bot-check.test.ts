import { describe, expect, it } from 'vitest';
import {
  BOT_CHECK_ACTIONS,
  BOT_CHECK_ERROR_CODES,
  BOT_CHECK_HEADER,
  BOT_CHECK_TOKEN_MAX_LENGTH,
} from './bot-check.js';

describe('the bot check names', () => {
  it('keeps the header, the limit and the two codes the page and the server agree on', () => {
    expect(BOT_CHECK_HEADER).toBe('x-bot-check');
    expect(BOT_CHECK_TOKEN_MAX_LENGTH).toBe(2048);
    expect(BOT_CHECK_ERROR_CODES).toEqual({
      failed: 'BOT_CHECK_FAILED',
      unavailable: 'BOT_CHECK_UNAVAILABLE',
    });
  });

  it('checks the three public forms and never the sign-in', () => {
    expect([...BOT_CHECK_ACTIONS]).toEqual(['register', 'password-reset', 'contact']);
    expect(BOT_CHECK_ACTIONS).not.toContain('login');
  });

  it('keeps every action inside what Turnstile accepts: 32 letters, digits, "_" and "-"', () => {
    for (const action of BOT_CHECK_ACTIONS) {
      expect(action).toMatch(/^[A-Za-z0-9_-]{1,32}$/);
    }
  });
});
