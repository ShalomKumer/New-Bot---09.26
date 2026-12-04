import { describe, expect, it } from 'vitest';
import * as proposalModule from './proposal.js';
import {
  PROPOSAL_WARN_AFTER_MS,
  lastProposalViewSchema,
  proposalOrderViewSchema,
  proposalPhaseOf,
  proposalStateSchema,
  proposalViewSchema,
} from './proposal.js';

describe('proposalStateSchema', () => {
  it('names the seven states of docs/engine.md, "Manual mode"', () => {
    expect(proposalStateSchema.options).toEqual([
      'waiting',
      'approved',
      'skipped',
      'expired',
      'replaced',
      'cancelled_out',
      'cancelled',
    ]);
  });
});

describe('the time of a proposal', () => {
  it('is the decided 30 minutes for the warning, and there is no cap: a proposal never expires by time (ADR-11)', () => {
    expect(PROPOSAL_WARN_AFTER_MS).toBe(30 * 60 * 1000);
    expect(Object.keys(proposalModule).filter((name) => /EXPIRE/i.test(name))).toEqual([]);
  });
});

describe('proposalPhaseOf', () => {
  const warnAt = new Date('2026-11-23T10:30:00.000Z');

  it('is fresh before the warning time', () => {
    const now = new Date(warnAt.getTime() - 1);
    expect(proposalPhaseOf({ state: 'waiting', warnAt }, now)).toBe('fresh');
  });

  it('is the price warning from the warning time on, the second it starts included', () => {
    expect(proposalPhaseOf({ state: 'waiting', warnAt }, warnAt)).toBe('price_may_have_changed');
    expect(proposalPhaseOf({ state: 'waiting', warnAt }, new Date(warnAt.getTime() + 60_000))).toBe(
      'price_may_have_changed',
    );
  });

  it('says nothing about a proposal that is not waiting', () => {
    for (const state of proposalStateSchema.options.filter((s) => s !== 'waiting')) {
      expect(proposalPhaseOf({ state, warnAt }, warnAt), state).toBeNull();
    }
  });
});

describe('proposalViewSchema', () => {
  const view = {
    id: 'a'.repeat(24),
    connectionId: 'b'.repeat(24),
    side: 'buy',
    symbol: 'ADAUSDT',
    exchange: 'binance',
    price: '0.4521',
    state: 'waiting',
    phase: 'fresh',
    signalReceivedAt: '2026-11-23T10:00:00.000Z',
    warnAt: '2026-11-23T10:30:00.000Z',
    decidedAt: null,
  };

  it('accepts exactly the allowlisted fields', () => {
    expect(proposalViewSchema.safeParse(view).success).toBe(true);
  });

  it('refuses a field it does not name (a size, an account, the raw alert, a cap that no longer exists)', () => {
    for (const extra of ['size', 'accountExchangeUid', 'rawPayload', 'userId', 'expiresAt']) {
      expect(proposalViewSchema.safeParse({ ...view, [extra]: 'x' }).success, extra).toBe(false);
    }
  });
});

describe('proposalOrderViewSchema', () => {
  it('is three words and nothing else: no error text, no exchange answer, no amount', () => {
    expect(
      proposalOrderViewSchema.safeParse({
        status: 'failed',
        skipReason: null,
        failureKind: 'unknown',
      }).success,
    ).toBe(true);
    for (const extra of ['error', 'exchangeResponse', 'executedQuantity', 'averagePrice', 'id']) {
      expect(
        proposalOrderViewSchema.safeParse({
          status: 'filled',
          skipReason: null,
          failureKind: null,
          [extra]: 'x',
        }).success,
        extra,
      ).toBe(false);
    }
  });

  it('takes only the closed lists of statuses, reasons and kinds', () => {
    expect(
      proposalOrderViewSchema.safeParse({ status: 'done', skipReason: null, failureKind: null })
        .success,
    ).toBe(false);
    expect(
      proposalOrderViewSchema.safeParse({
        status: 'skipped',
        skipReason: 'tired',
        failureKind: null,
      }).success,
    ).toBe(false);
    expect(
      proposalOrderViewSchema.safeParse({ status: 'failed', skipReason: null, failureKind: 'oops' })
        .success,
    ).toBe(false);
  });
});

describe('lastProposalViewSchema', () => {
  it('is the proposal view plus its order, and no other key', () => {
    expect(Object.keys(lastProposalViewSchema.shape).sort()).toEqual(
      [...Object.keys(proposalViewSchema.shape), 'order'].sort(),
    );
  });
});
