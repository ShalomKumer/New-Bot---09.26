import { describe, expect, it } from 'vitest';
import {
  PROPOSAL_EXPIRES_AFTER_MS,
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

describe('the two times of a proposal', () => {
  it('are the decided 30 minutes and 24 hours, and the warning comes first', () => {
    expect(PROPOSAL_WARN_AFTER_MS).toBe(30 * 60 * 1000);
    expect(PROPOSAL_EXPIRES_AFTER_MS).toBe(24 * 60 * 60 * 1000);
    expect(PROPOSAL_WARN_AFTER_MS).toBeLessThan(PROPOSAL_EXPIRES_AFTER_MS);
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
    expiresAt: '2026-11-24T10:00:00.000Z',
    decidedAt: null,
  };

  it('accepts exactly the allowlisted fields', () => {
    expect(proposalViewSchema.safeParse(view).success).toBe(true);
  });

  it('refuses a field it does not name (a size, an account, the raw alert)', () => {
    for (const extra of ['size', 'accountExchangeUid', 'rawPayload', 'userId']) {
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
