import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { StrategySignalsPage } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../../api/http.js';
import { NETWORK_ERROR_MESSAGE } from '../../../api/messages.js';
import * as words from '../../../lib/strategy-history/historyWords.js';
import {
  createFakeStrategySignalsClient,
  sampleSignalRow,
  sampleSignalsPage,
  sampleSignalsSummary,
} from '../../../test/fakeStrategySignalsClient.js';
import { waitForLoaded } from '../../../test/loading.js';
import { renderApp } from '../../../test/render.js';
import { StrategyHistorySection } from './StrategyHistorySection.js';

const LAST_AT = '2026-11-30T21:59:00.000Z';

/** A first page: `rows` on it, the counters of a strategy that sent `total` of them (some of each side unless named), and a way to more. */
const firstPage = (
  rows: ReturnType<typeof sampleSignalRow>[],
  {
    total = rows.length,
    buys,
    sells,
    nextCursor = null,
  }: Partial<{
    total: number;
    buys: number;
    sells: number;
    nextCursor: string | null;
  }> = {},
): StrategySignalsPage =>
  sampleSignalsPage({
    signals: rows,
    nextCursor,
    summary: sampleSignalsSummary({
      total,
      buys: buys ?? Math.ceil(total / 2),
      sells: sells ?? Math.floor(total / 2),
      lastAt: LAST_AT,
    }),
  });

const laterPage = (
  rows: ReturnType<typeof sampleSignalRow>[],
  nextCursor: string | null = null,
): StrategySignalsPage => ({ signals: rows, nextCursor, summary: null });

const renderSection = async ({
  first = sampleSignalsPage(),
  symbol = 'BTCUSDT',
  asOperator = false,
  error,
}: {
  first?: StrategySignalsPage;
  symbol?: string;
  asOperator?: boolean;
  /** The first page cannot be read: the API answers with this. */
  error?: unknown;
} = {}) => {
  const strategySignalsClient = createFakeStrategySignalsClient();
  const route = asOperator
    ? strategySignalsClient.forStrategyAsOperator
    : strategySignalsClient.forStrategy;
  if (error === undefined) route.mockResolvedValue(first);
  else route.mockRejectedValue(error);
  const view = renderApp(
    <StrategyHistorySection strategyId="strategy-1" symbol={symbol} asOperator={asOperator} />,
    { strategySignalsClient },
  );
  await waitForLoaded();
  return { strategySignalsClient, route, ...view };
};

const rowsOf = () =>
  within(screen.getByRole('list', { name: words.LIST_LABEL })).getAllByRole('listitem');

/** A promise the test settles by hand, for an answer that must come at a chosen moment. */
const pending = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
};

describe("StrategyHistorySection - the history of a strategy's signals", () => {
  describe('a strategy that has sent nothing', () => {
    it('says so in words, with the heading and the facts sentence, and shows no counter and no zero', async () => {
      const { container } = await renderSection();

      expect(screen.getByRole('heading', { level: 2, name: words.HISTORY_HEADING })).toBeVisible();
      expect(screen.getByText(words.HISTORY_FACTS)).toBeVisible();
      expect(screen.getByText(words.HISTORY_EMPTY)).toBeVisible();
      expect(screen.queryByRole('list')).not.toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      expect(container.textContent).not.toMatch(/(^|\D)0(\D|$)/);
    });
  });

  describe('loading', () => {
    it('keeps the heading and the sentence that a past result says nothing about a future one while it waits', async () => {
      const waiting = pending<StrategySignalsPage>();
      const strategySignalsClient = createFakeStrategySignalsClient();
      strategySignalsClient.forStrategy.mockReturnValue(waiting.promise);

      renderApp(
        <StrategyHistorySection strategyId="strategy-1" symbol="BTCUSDT" asOperator={false} />,
        {
          strategySignalsClient,
        },
      );

      expect(await screen.findByText('טוען', { selector: '[role="status"]' })).toBeVisible();
      expect(screen.getByRole('heading', { level: 2, name: words.HISTORY_HEADING })).toBeVisible();
      expect(screen.getByText(words.HISTORY_FACTS)).toBeVisible();
      await act(async () => {
        waiting.resolve(sampleSignalsPage());
      });
    });
  });

  describe('a strategy that sent signals', () => {
    it('shows the four counters and a row per signal, newest first as the server sent them', async () => {
      const rows = [
        sampleSignalRow({ action: 'sell', price: '46000', receivedAt: '2026-11-30T21:59:00.000Z' }),
        sampleSignalRow({
          action: 'buy',
          price: '45000.5',
          receivedAt: '2026-11-29T10:00:00.000Z',
        }),
        sampleSignalRow({ action: 'buy', price: '44000', receivedAt: '2026-11-28T10:00:00.000Z' }),
      ];
      await renderSection({ first: firstPage(rows, { buys: 2, sells: 1 }) });

      const counters = within(screen.getByRole('list', { name: words.COUNTERS_LABEL }));
      expect(counters.getAllByRole('listitem')).toHaveLength(4);
      const cardOf = (label: string) => screen.getByText(label).closest('li') as HTMLElement;
      expect(within(cardOf(words.TOTAL_LABEL)).getByText('3')).toBeVisible();
      expect(within(cardOf(words.BUYS_LABEL)).getByText('2')).toBeVisible();
      expect(within(cardOf(words.SELLS_LABEL)).getByText('1')).toBeVisible();
      expect(within(cardOf(words.LAST_LABEL)).getByText(/2026/)).toBeVisible();

      const list = rowsOf();
      expect(list).toHaveLength(3);
      expect(within(list[0]!).getByText('מכירה')).toBeVisible();
      expect(within(list[1]!).getByText('קנייה')).toBeVisible();
      expect(within(list[0]!).getByText('46,000')).toBeVisible();
      expect(within(list[1]!).getByText('45,000.5')).toBeVisible();
    });

    it('says "not yet" for a side that sent none, and never 0', async () => {
      const { container } = await renderSection({
        first: firstPage(
          [sampleSignalRow({ action: 'sell' }), sampleSignalRow({ action: 'sell' })],
          {
            buys: 0,
            sells: 2,
          },
        ),
      });

      const buys = screen.getByText(words.BUYS_LABEL).closest('li') as HTMLElement;
      expect(within(buys).getByText('אין עדיין')).toBeVisible();
      const sells = screen.getByText(words.SELLS_LABEL).closest('li') as HTMLElement;
      expect(within(sells).getByText('2')).toBeVisible();
      expect(container.textContent).not.toMatch(/(^|\D)0(\D|$)/);
    });

    it('shows a price under a cent as it came and never rounds it to nothing', async () => {
      await renderSection({
        symbol: 'SHIBUSDT',
        first: firstPage([sampleSignalRow({ symbol: 'SHIBUSDT', price: '0.00001234' })]),
      });

      expect(screen.getByText('0.00001234')).toBeVisible();
    });

    it('says what the price is and is not, once, under the list', async () => {
      await renderSection({ first: firstPage([sampleSignalRow()]) });

      expect(screen.getAllByText(words.HISTORY_PRICE_NOTE)).toHaveLength(1);
    });

    it("names the pair on a row whose pair is not the strategy's now, and only on that row", async () => {
      await renderSection({
        symbol: 'ETHUSDT',
        first: firstPage([
          sampleSignalRow({ symbol: 'ETHUSDT' }),
          sampleSignalRow({ symbol: 'BTCUSDT' }),
        ]),
      });

      const [same, other] = rowsOf();
      expect(within(same!).queryByText(new RegExp(words.PAIR_THEN))).not.toBeInTheDocument();
      expect(within(other!).getByText(new RegExp(words.PAIR_THEN))).toBeVisible();
      expect(within(other!).getByText('BTCUSDT')).toBeVisible();
    });

    it('prints no percent and no word of gain or loss anywhere, and every list carries its role', async () => {
      const { container } = await renderSection({
        first: firstPage([sampleSignalRow(), sampleSignalRow({ action: 'sell' })], {
          nextCursor: 'c-1',
          total: 5,
        }),
      });

      expect(container.textContent).not.toContain('%');
      expect(container.textContent).not.toMatch(/אחוז|רווח|הפסד|תשואה/);
      for (const list of container.querySelectorAll('ul, ol')) {
        expect(list).toHaveAttribute('role', 'list');
      }
    });

    it("asks the operator's route for the operator and the person's for a person", async () => {
      const operator = await renderSection({
        asOperator: true,
        first: firstPage([sampleSignalRow()]),
      });
      expect(operator.strategySignalsClient.forStrategyAsOperator).toHaveBeenCalledWith(
        'strategy-1',
        undefined,
      );
      expect(operator.strategySignalsClient.forStrategy).not.toHaveBeenCalled();
      operator.unmount();

      const person = await renderSection({ first: firstPage([sampleSignalRow()]) });
      expect(person.strategySignalsClient.forStrategy).toHaveBeenCalledWith(
        'strategy-1',
        undefined,
      );
      expect(person.strategySignalsClient.forStrategyAsOperator).not.toHaveBeenCalled();
    });
  });

  describe('show more', () => {
    it('adds the next page under the rows, keeps the counters, and says how many of how many are shown', async () => {
      const user = userEvent.setup();
      const { route } = await renderSection({
        first: firstPage([sampleSignalRow(), sampleSignalRow()], {
          total: 3,
          buys: 2,
          sells: 1,
          nextCursor: 'cursor-1',
        }),
      });
      expect(screen.getByRole('status', { name: '' })).toHaveTextContent(words.shownCount(2, 3));
      route.mockResolvedValueOnce(laterPage([sampleSignalRow({ action: 'sell' })]));

      await user.click(screen.getByRole('button', { name: words.SHOW_MORE }));

      await waitFor(() => expect(rowsOf()).toHaveLength(3));
      expect(route).toHaveBeenLastCalledWith('strategy-1', 'cursor-1');
      expect(screen.getByText(words.shownCount(3, 3))).toBeVisible();
      // The counters are the first page's: they did not move.
      const total = screen.getByText(words.TOTAL_LABEL).closest('li') as HTMLElement;
      expect(within(total).getByText('3')).toBeVisible();
    });

    it('swallows a second press while a page is on its way, and the button keeps its place with aria-disabled', async () => {
      const user = userEvent.setup();
      const { route } = await renderSection({
        first: firstPage([sampleSignalRow()], { total: 3, nextCursor: 'cursor-1' }),
      });
      const next = pending<StrategySignalsPage>();
      route.mockReturnValueOnce(next.promise);

      const button = screen.getByRole('button', { name: words.SHOW_MORE });
      await user.click(button);
      await user.click(button);

      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).not.toBeDisabled();
      expect(route).toHaveBeenCalledTimes(2); // the first page, and ONE more
      await act(async () => {
        next.resolve(laterPage([sampleSignalRow(), sampleSignalRow()], 'cursor-2'));
      });
      await waitFor(() => expect(rowsOf()).toHaveLength(3));
      expect(screen.getByRole('button', { name: words.SHOW_MORE })).not.toHaveAttribute(
        'aria-disabled',
      );
    });

    it('is gone with the last page, and the focus goes to the first row that page added', async () => {
      const user = userEvent.setup();
      const { route } = await renderSection({
        first: firstPage([sampleSignalRow()], { total: 3, nextCursor: 'cursor-1' }),
      });
      const added = [sampleSignalRow({ action: 'sell' }), sampleSignalRow()];
      route.mockResolvedValueOnce(laterPage(added));

      await user.click(screen.getByRole('button', { name: words.SHOW_MORE }));

      await waitFor(() =>
        expect(screen.queryByRole('button', { name: words.SHOW_MORE })).not.toBeInTheDocument(),
      );
      await waitFor(() => expect(rowsOf()[1]).toHaveFocus());
    });

    it('keeps the ring of the focus on a row, so a keyboard user sees where it went (WCAG 2.4.7)', async () => {
      await renderSection({ first: firstPage([sampleSignalRow()]) });

      const [row] = rowsOf();
      expect(row).toHaveAttribute('tabindex', '-1');
      expect(row!.className).not.toContain('outline-none');
      expect(row!.className).toContain('focus-visible:outline-offset-[-4px]');
    });

    it('keeps the focus on the button while there is another page', async () => {
      const user = userEvent.setup();
      const { route } = await renderSection({
        first: firstPage([sampleSignalRow()], { total: 5, nextCursor: 'cursor-1' }),
      });
      route.mockResolvedValueOnce(laterPage([sampleSignalRow()], 'cursor-2'));

      const button = screen.getByRole('button', { name: words.SHOW_MORE });
      await user.click(button);

      await waitFor(() => expect(rowsOf()).toHaveLength(2));
      expect(screen.getByRole('button', { name: words.SHOW_MORE })).toHaveFocus();
    });

    it('does not show a signal twice when a page repeats one', async () => {
      const user = userEvent.setup();
      const repeated = sampleSignalRow();
      const { route } = await renderSection({
        first: firstPage([repeated], { total: 2, nextCursor: 'cursor-1' }),
      });
      route.mockResolvedValueOnce(laterPage([repeated, sampleSignalRow()]));

      await user.click(screen.getByRole('button', { name: words.SHOW_MORE }));

      await waitFor(() => expect(rowsOf()).toHaveLength(2));
    });

    it('keeps the rows when a page cannot be read, says why in the words of its code, and the same button tries again', async () => {
      const user = userEvent.setup();
      const { route } = await renderSection({
        first: firstPage([sampleSignalRow(), sampleSignalRow()], {
          total: 4,
          nextCursor: 'cursor-1',
        }),
      });
      route.mockRejectedValueOnce(new NetworkError());

      await user.click(screen.getByRole('button', { name: words.SHOW_MORE }));

      expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeVisible();
      expect(rowsOf()).toHaveLength(2);
      const button = screen.getByRole('button', { name: words.SHOW_MORE });
      expect(button).toHaveFocus();

      route.mockResolvedValueOnce(laterPage([sampleSignalRow(), sampleSignalRow()]));
      await user.click(button);

      await waitFor(() => expect(rowsOf()).toHaveLength(4));
      expect(screen.queryByText(NETWORK_ERROR_MESSAGE)).not.toBeInTheDocument();
    });
  });

  describe('a first page that cannot be read', () => {
    it('shows the error in words with no character, no orange button and no server text, and keeps the heading and the sentence', async () => {
      await renderSection({
        error: new ApiError(500, 'INTERNAL_ERROR', 'MongoServerError: secret'),
      });

      expect(screen.getByRole('heading', { level: 2, name: words.HISTORY_HEADING })).toBeVisible();
      expect(screen.getByText(words.HISTORY_FACTS)).toBeVisible();
      expect(screen.getByRole('alert')).toBeVisible();
      expect(document.querySelector('[data-or="peek"]')).toBeNull();
      expect(document.body.textContent).not.toContain('MongoServerError');
      expect(screen.queryByRole('list')).not.toBeInTheDocument();
    });

    it('tries again from the loading state and moves the focus to the heading, because the button that was pressed leaves', async () => {
      const user = userEvent.setup();
      const { route } = await renderSection({ error: new NetworkError() });
      route.mockResolvedValueOnce(firstPage([sampleSignalRow()]));

      await user.click(screen.getByRole('button', { name: 'נסו שוב' }));

      expect(screen.getByRole('heading', { level: 2, name: words.HISTORY_HEADING })).toHaveFocus();
      await waitFor(() => expect(rowsOf()).toHaveLength(1));
    });

    it('treats a first page that comes without its counters as not read, and never invents them', async () => {
      await renderSection({
        first: { signals: [sampleSignalRow()], nextCursor: null, summary: null },
      });

      expect(screen.getByRole('alert')).toBeVisible();
      expect(screen.queryByRole('list')).not.toBeInTheDocument();
    });
  });

  describe('another strategy', () => {
    it('drops an answer that comes back for the strategy the section has left', async () => {
      const slow = pending<StrategySignalsPage>();
      const strategySignalsClient = createFakeStrategySignalsClient();
      strategySignalsClient.forStrategy.mockImplementation((id) =>
        id === 'strategy-a'
          ? slow.promise
          : Promise.resolve(firstPage([sampleSignalRow({ price: '222' })])),
      );
      const user = userEvent.setup();
      const Switcher = () => {
        const [id, setId] = useState('strategy-a');
        return (
          <>
            <button onClick={() => setId('strategy-b')}>switch</button>
            <StrategyHistorySection strategyId={id} symbol="BTCUSDT" asOperator={false} />
          </>
        );
      };
      renderApp(<Switcher />, { strategySignalsClient });

      await user.click(screen.getByRole('button', { name: 'switch' }));
      await waitFor(() => expect(rowsOf()).toHaveLength(1));
      await act(async () => {
        slow.resolve(
          firstPage([sampleSignalRow({ price: '111' }), sampleSignalRow({ price: '112' })]),
        );
      });

      expect(rowsOf()).toHaveLength(1);
      expect(screen.getByText('222')).toBeVisible();
      expect(screen.queryByText('111')).not.toBeInTheDocument();
    });
  });
});
