import { vi } from 'vitest';
import type { LastProposalView, ProposalsClient, ProposalView } from '../api/proposalsClient.js';

/** A proposal that waits, for a bot, a minute old: the usual starting point of a test of the card. */
export const sampleProposal = (overrides: Partial<ProposalView> = {}): ProposalView => ({
  id: 'proposal-1',
  connectionId: 'conn-1',
  side: 'buy',
  symbol: 'BTCUSDT',
  exchange: 'binance',
  price: '45000.5',
  state: 'waiting',
  phase: 'fresh',
  signalReceivedAt: '2026-11-24T10:00:00.000Z',
  warnAt: '2026-11-24T10:30:00.000Z',
  expiresAt: '2026-11-25T10:00:00.000Z',
  decidedAt: null,
  ...overrides,
});

/** The last decision about a bot: an approval with its order sent by default. */
export const sampleLastProposal = (
  overrides: Partial<LastProposalView> = {},
): LastProposalView => ({
  ...sampleProposal({
    state: 'approved',
    phase: null,
    decidedAt: '2026-11-24T10:05:00.000Z',
  }),
  order: { status: 'pending', skipReason: null, failureKind: null },
  ...overrides,
});

export interface FakeProposalsClient extends ProposalsClient {
  readonly listWaiting: ReturnType<typeof vi.fn<ProposalsClient['listWaiting']>>;
  readonly last: ReturnType<typeof vi.fn<ProposalsClient['last']>>;
  readonly approve: ReturnType<typeof vi.fn<ProposalsClient['approve']>>;
  readonly skip: ReturnType<typeof vi.fn<ProposalsClient['skip']>>;
}

/** Starts with nothing waiting and no last decision; the decisions are unprogrammed and a test makes them answer. */
export const createFakeProposalsClient = (): FakeProposalsClient => ({
  listWaiting: vi.fn<ProposalsClient['listWaiting']>().mockResolvedValue([]),
  last: vi.fn<ProposalsClient['last']>().mockResolvedValue(null),
  approve: vi.fn<ProposalsClient['approve']>(),
  skip: vi.fn<ProposalsClient['skip']>(),
});
