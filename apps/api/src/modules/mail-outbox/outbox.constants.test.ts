import { describe, expect, it } from 'vitest';
import {
  MAIL_GIVE_UP_AFTER_MS,
  MAIL_KEPT_MS,
  MAIL_LEASE_MS,
  MAIL_RETRY_BASE_MS,
  MAIL_RETRY_MAX_MS,
  MAIL_TICK_MS,
  MAILS_PER_TICK,
} from './outbox.constants.js';

describe('the numbers of the outbox', () => {
  it('a lease outlasts the mail provider: a connection of 5 s and a request of 10 s, with room to build the letter', () => {
    expect(MAIL_LEASE_MS).toBeGreaterThan(5_000 + 10_000);
  });

  it('a tick is short: the worker looks often and never sends a long list at once', () => {
    expect(MAIL_TICK_MS).toBeLessThanOrEqual(10_000);
    expect(MAILS_PER_TICK).toBeLessThanOrEqual(50);
  });

  it('the waits between tries grow from a minute to an hour, and the give-up is far past the last of them', () => {
    expect(MAIL_RETRY_BASE_MS).toBe(60_000);
    expect(MAIL_RETRY_MAX_MS).toBe(60 * 60_000);
    expect(MAIL_GIVE_UP_AFTER_MS).toBeGreaterThan(MAIL_RETRY_MAX_MS * 2);
  });

  it('a mail is given up after a day and a finished row is kept a week, as decided with the user', () => {
    expect(MAIL_GIVE_UP_AFTER_MS).toBe(24 * 60 * 60_000);
    expect(MAIL_KEPT_MS).toBe(7 * 24 * 60 * 60_000);
  });
});
