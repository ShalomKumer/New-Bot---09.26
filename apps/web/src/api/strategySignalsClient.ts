import type { StrategySignalsPage } from '@app/shared';
import type { HttpClient } from './http.js';

/**
 * What the app asks of the API about a strategy's history of signals (`GET /api/bots/:id/signals`, and the operator's
 * `/api/admin/bots/:id/signals`): one page at a time, newest first, facts only. Read only. The first page (no cursor) carries the counters, a
 * later page does not. A strategy that is not in the catalog answers `404` for a person, like one that does not exist.
 */
export interface StrategySignalsClient {
  /** A page of the history for a signed-in person; `cursor` is the `nextCursor` of the page before. */
  forStrategy(strategyId: string, cursor?: string): Promise<StrategySignalsPage>;
  /** The same for the operator, for a strategy of any state. */
  forStrategyAsOperator(strategyId: string, cursor?: string): Promise<StrategySignalsPage>;
}

/** What the strategy signals client is built from. */
export interface StrategySignalsClientOptions {
  /** Always the app's shared http layer, so refresh-and-retry is coordinated with the other clients. */
  readonly http: HttpClient;
}

/** The address of one page: the id and the cursor are data, so whatever they hold cannot add a segment or a parameter. */
const addressOf = (prefix: string, strategyId: string, cursor: string | undefined): string => {
  const path = `${prefix}/${encodeURIComponent(strategyId)}/signals`;
  return cursor === undefined ? path : `${path}?cursor=${encodeURIComponent(cursor)}`;
};

/** Builds the strategy signals client: each method is one call of the API. */
export const createStrategySignalsClient = ({
  http,
}: StrategySignalsClientOptions): StrategySignalsClient => ({
  forStrategy: (strategyId, cursor) =>
    http.request<StrategySignalsPage>(addressOf('/api/bots', strategyId, cursor), {
      method: 'GET',
    }),
  forStrategyAsOperator: (strategyId, cursor) =>
    http.request<StrategySignalsPage>(addressOf('/api/admin/bots', strategyId, cursor), {
      method: 'GET',
    }),
});
