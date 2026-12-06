import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { orderStatusSchema, type BotTradesPage } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../../api/http.js';
import { NETWORK_ERROR_MESSAGE } from '../../../api/messages.js';
import * as words from '../../../lib/bot-trades/tradeWords.js';
import {
  FAILURE_KIND_WORDS,
  ORDER_STATUS_WORDS,
  SKIP_REASON_WORDS,
} from '../../../lib/bots/proposalWords.js';
import {
  createFakeBotTradesClient,
  sampleTradeRow,
  sampleTradesPage,
} from '../../../test/fakeBotTradesClient.js';
import { waitForLoaded } from '../../../test/loading.js';
import { renderApp } from '../../../test/render.js';
import { BotTradesSection } from './BotTradesSection.js';

const ID = 'conn-1';

type Row = ReturnType<typeof sampleTradeRow>;

/** A page of the bot's orders, with the way to more when `nextCursor` is given. */
const pageOf = (trades: Row[], nextCursor: string | null = null): BotTradesPage =>
  sampleTradesPage({ trades, nextCursor });

const renderSection = async ({
  first = sampleTradesPage(),
  error,
}: {
  first?: BotTradesPage;
  /** The first page cannot be read: the API answers with this. */
  error?: unknown;
} = {}) => {
  const botTradesClient = createFakeBotTradesClient();
  if (error === undefined) botTradesClient.forBot.mockResolvedValue(first);
  else botTradesClient.forBot.mockRejectedValue(error);
  const view = renderApp(<BotTradesSection connectionId={ID} />, { botTradesClient });
  await waitForLoaded();
  return { botTradesClient, route: botTradesClient.forBot, ...view };
};

const rowsOf = () =>
  within(screen.getByRole('list', { name: words.TRADES_LIST_LABEL })).getAllByRole('listitem');

/** A promise the test settles by hand, for an answer that must come at a chosen moment. */
const pending = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((ok) => {
    resolve = ok;
  });
  return { promise, resolve };
};

describe("BotTradesSection - the orders of one bot's list", () => {
  describe('a bot that has made no order', () => {
    it('says so in words, with the heading and the facts sentence, and shows no list, no button and no zero', async () => {
      const { container } = await renderSection();

      expect(screen.getByRole('heading', { level: 2, name: words.TRADES_HEADING })).toBeVisible();
      expect(screen.getByText(words.TRADES_FACTS)).toBeVisible();
      expect(screen.getByText(words.TRADES_EMPTY)).toBeVisible();
      expect(screen.queryByRole('list')).not.toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      expect(container.textContent).not.toMatch(/(^|\D)0(\D|$)/);
    });

    it('asks only for this bot, once, and for its first page', async () => {
      const { route } = await renderSection();

      expect(route).toHaveBeenCalledTimes(1);
      expect(route).toHaveBeenCalledWith(ID, undefined);
    });
  });

  describe('loading', () => {
    it('keeps the heading and the facts sentence while it waits', async () => {
      const waiting = pending<BotTradesPage>();
      const botTradesClient = createFakeBotTradesClient();
      botTradesClient.forBot.mockReturnValue(waiting.promise);

      renderApp(<BotTradesSection connectionId={ID} />, { botTradesClient });

      expect(screen.getByRole('heading', { level: 2, name: words.TRADES_HEADING })).toBeVisible();
      expect(screen.getByText(words.TRADES_FACTS)).toBeVisible();
      expect(screen.queryByRole('list')).not.toBeInTheDocument();
      await act(async () => {
        waiting.resolve(pageOf([]));
      });
    });
  });

  describe('the rows', () => {
    it('shows a row for each order, newest first as the server sent them, with the number shown said in words', async () => {
      await renderSection({
        first: pageOf([
          sampleTradeRow({ symbol: 'ADAUSDT', side: 'sell' }),
          sampleTradeRow({ symbol: 'BTCUSDT', side: 'buy' }),
        ]),
      });

      const rows = rowsOf();
      expect(rows).toHaveLength(2);
      expect(within(rows[0]!).getByText('מכירה')).toBeVisible();
      expect(within(rows[0]!).getByText('ADAUSDT')).toBeVisible();
      expect(within(rows[1]!).getByText('קנייה')).toBeVisible();
      expect(within(rows[1]!).getByText('BTCUSDT')).toBeVisible();
      expect(screen.getByRole('status', { name: '' })).toHaveTextContent(words.shownTrades(2));
    });

    it('shows what the exchange filled, each figure with its own coin, and the price as it was written', async () => {
      await renderSection({
        first: pageOf([
          sampleTradeRow({
            quantity: '1234.5',
            total: '1500.1',
            averagePrice: '1.215123',
            baseAsset: 'ADA',
            quoteAsset: 'USDT',
          }),
        ]),
      });

      const row = rowsOf()[0]!;
      expect(within(row).getByText(words.TRADE_STATUS_FLAG.filled)).toBeVisible();
      expect(within(row).getByText('1,234.5 ADA')).toBeVisible();
      expect(within(row).getByText('1,500.10 USDT')).toBeVisible();
      expect(within(row).getByText('1.215123 USDT')).toBeVisible();
    });

    it('says what the figures are and are not, once, under the list', async () => {
      await renderSection({ first: pageOf([sampleTradeRow(), sampleTradeRow()]) });

      expect(screen.getAllByText(words.TRADES_AMOUNTS_NOTE)).toHaveLength(1);
      expect(words.TRADES_AMOUNTS_NOTE).toMatch(/לפני עמלות/);
    });

    it('says a part fill is a part, and shows the figures of the part', async () => {
      await renderSection({
        first: pageOf([
          sampleTradeRow({ status: 'partially_filled', quantity: '60', total: '27.3' }),
        ]),
      });

      const row = rowsOf()[0]!;
      expect(within(row).getByText(words.TRADE_STATUS_FLAG.partially_filled)).toBeVisible();
      expect(within(row).getByText(words.PARTIAL_FILL_NOTE)).toBeVisible();
      expect(within(row).getByText('60 ADA')).toBeVisible();
    });

    it('shows no figure and no zero for an order that did not trade, and says why by the closed reason', async () => {
      await renderSection({
        first: pageOf([
          sampleTradeRow({
            status: 'rejected',
            failureKind: 'insufficient_balance',
            quantity: null,
            total: null,
            averagePrice: null,
            completedAt: null,
          }),
        ]),
      });

      const row = rowsOf()[0]!;
      expect(within(row).getByText(words.TRADE_STATUS_FLAG.rejected)).toBeVisible();
      expect(row).toHaveTextContent(ORDER_STATUS_WORDS.rejected);
      expect(row).toHaveTextContent(FAILURE_KIND_WORDS.insufficient_balance);
      expect(row.querySelector('.num')?.textContent).toBe('ADAUSDT');
      expect(row.textContent).not.toMatch(/(^|\D)0(\D|$)/);
    });

    it('says why an order was never sent', async () => {
      await renderSection({
        first: pageOf([
          sampleTradeRow({
            status: 'skipped',
            skipReason: 'nothing_to_sell',
            quantity: null,
            total: null,
            averagePrice: null,
            baseAsset: null,
            quoteAsset: null,
          }),
        ]),
      });

      const row = rowsOf()[0]!;
      expect(within(row).getByText(words.TRADE_STATUS_FLAG.skipped)).toBeVisible();
      expect(row).toHaveTextContent(SKIP_REASON_WORDS.nothing_to_sell);
    });

    it('says an order whose outcome is not known may have traded, and never says it failed', async () => {
      await renderSection({
        first: pageOf([
          sampleTradeRow({
            status: 'unconfirmed',
            quantity: null,
            total: null,
            averagePrice: null,
          }),
        ]),
      });

      const row = rowsOf()[0]!;
      expect(within(row).getByText(words.TRADE_STATUS_FLAG.unconfirmed)).toBeVisible();
      expect(row).toHaveTextContent(ORDER_STATUS_WORDS.unconfirmed);
      expect(row.textContent).not.toMatch(/נכשל|בוטל|לא נשלח/);
    });

    it('says the figures were not recorded for an order that traded without them, and shows no number for them', async () => {
      await renderSection({
        first: pageOf([
          sampleTradeRow({
            baseAsset: null,
            quoteAsset: null,
            quantity: '100',
            total: '45.5',
            averagePrice: '0.455',
          }),
        ]),
      });

      const row = rowsOf()[0]!;
      expect(within(row).getByText(words.FIGURES_NOT_RECORDED)).toBeVisible();
      expect(row).not.toHaveTextContent(/100|45\.5|0\.455/);
    });

    it('names the sub-account of an order the bot made on another one, and only on that row', async () => {
      await renderSection({
        first: pageOf([
          sampleTradeRow({ otherAccountLabel: 'Binance · חשבון ישן' }),
          sampleTradeRow(),
        ]),
      });

      const [moved, present] = rowsOf();
      expect(within(moved!).getByText(/הפקודה נעשתה בתת-חשבון אחר/)).toBeVisible();
      expect(within(moved!).getByText('Binance · חשבון ישן')).toBeVisible();
      expect(within(present!).queryByText(/תת-חשבון אחר/)).not.toBeInTheDocument();
    });

    it('says an order was made on the other market, in the words of the numbers, and only on that row', async () => {
      await renderSection({
        first: pageOf([sampleTradeRow({ otherNetwork: 'mainnet' }), sampleTradeRow()]),
      });

      const [real, same] = rowsOf();
      expect(within(real!).getByText(/הפקודה נעשתה ברשת אחרת: כסף אמיתי/)).toBeVisible();
      expect(within(same!).queryByText(/ברשת אחרת/)).not.toBeInTheDocument();
    });

    it('prints when an order ended only when that is a minute or more after the alert', async () => {
      await renderSection({
        first: pageOf([
          sampleTradeRow({
            signalAt: '2026-11-30T21:59:00.000Z',
            completedAt: '2026-11-30T22:30:00.000Z',
          }),
          sampleTradeRow({
            signalAt: '2026-11-30T21:59:00.000Z',
            completedAt: '2026-11-30T21:59:02.000Z',
          }),
        ]),
      });

      const [late, quick] = rowsOf();
      expect(within(late!).getByText(/הסתיימה:/)).toBeVisible();
      expect(within(quick!).queryByText(/הסתיימה:/)).not.toBeInTheDocument();
    });

    it('wears a flag with words for every state of an order, and prints no percent and no word of gain or loss, whatever the state', async () => {
      const trades = orderStatusSchema.options.map((status) => sampleTradeRow({ status }));
      await renderSection({ first: pageOf(trades) });

      const rows = rowsOf();
      expect(rows).toHaveLength(trades.length);
      orderStatusSchema.options.forEach((status, index) => {
        expect(within(rows[index]!).getByText(words.TRADE_STATUS_FLAG[status])).toBeVisible();
      });
      const text = document.body.textContent;
      expect(text).not.toContain('%');
      expect(text).not.toMatch(/אחוז|רווח|הרוויח|מרוויח|תשואה|הפסד|הפסיד|מפסיד/);
    });

    it('carries its role on the list, and keeps the ring of the focus on a row (WCAG 2.4.7)', async () => {
      await renderSection({ first: pageOf([sampleTradeRow()]) });

      const list = screen.getByRole('list', { name: words.TRADES_LIST_LABEL });
      expect(list.tagName).toBe('UL');
      expect(list).toHaveAttribute('role', 'list');
      const [row] = rowsOf();
      expect(row).toHaveAttribute('tabindex', '-1');
      expect(row!.className).not.toContain('outline-none');
      expect(row!.className).toContain('focus-visible:outline-offset-[-4px]');
    });
  });

  describe('show more', () => {
    it('adds the next page under the rows and says how many are shown', async () => {
      const user = userEvent.setup();
      const { route } = await renderSection({
        first: pageOf([sampleTradeRow(), sampleTradeRow()], 'cursor-1'),
      });
      route.mockResolvedValueOnce(pageOf([sampleTradeRow()], 'cursor-2'));

      await user.click(screen.getByRole('button', { name: words.SHOW_MORE_TRADES }));

      await waitFor(() => expect(rowsOf()).toHaveLength(3));
      expect(route).toHaveBeenLastCalledWith(ID, 'cursor-1');
      expect(screen.getByText(words.shownTrades(3))).toBeVisible();
    });

    it('swallows a second press while a page is on its way, and the button keeps its place with aria-disabled', async () => {
      const user = userEvent.setup();
      const { route } = await renderSection({ first: pageOf([sampleTradeRow()], 'cursor-1') });
      const next = pending<BotTradesPage>();
      route.mockReturnValueOnce(next.promise);

      const button = screen.getByRole('button', { name: words.SHOW_MORE_TRADES });
      await user.click(button);
      await user.click(button);

      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).not.toBeDisabled();
      expect(route).toHaveBeenCalledTimes(2); // the first page, and ONE more
      await act(async () => {
        next.resolve(pageOf([sampleTradeRow(), sampleTradeRow()], 'cursor-2'));
      });
      await waitFor(() => expect(rowsOf()).toHaveLength(3));
    });

    it('is gone with the last page, and the focus goes to the first row that page added', async () => {
      const user = userEvent.setup();
      const { route } = await renderSection({ first: pageOf([sampleTradeRow()], 'cursor-1') });
      route.mockResolvedValueOnce(pageOf([sampleTradeRow(), sampleTradeRow()]));

      await user.click(screen.getByRole('button', { name: words.SHOW_MORE_TRADES }));

      await waitFor(() =>
        expect(
          screen.queryByRole('button', { name: words.SHOW_MORE_TRADES }),
        ).not.toBeInTheDocument(),
      );
      await waitFor(() => expect(rowsOf()[1]).toHaveFocus());
    });

    it('keeps the focus on the button while there is another page', async () => {
      const user = userEvent.setup();
      const { route } = await renderSection({ first: pageOf([sampleTradeRow()], 'cursor-1') });
      route.mockResolvedValueOnce(pageOf([sampleTradeRow()], 'cursor-2'));

      await user.click(screen.getByRole('button', { name: words.SHOW_MORE_TRADES }));

      await waitFor(() => expect(rowsOf()).toHaveLength(2));
      expect(screen.getByRole('button', { name: words.SHOW_MORE_TRADES })).toHaveFocus();
    });

    it('does not show an order twice when a page repeats one', async () => {
      const user = userEvent.setup();
      const repeated = sampleTradeRow();
      const { route } = await renderSection({ first: pageOf([repeated], 'cursor-1') });
      route.mockResolvedValueOnce(pageOf([repeated, sampleTradeRow()]));

      await user.click(screen.getByRole('button', { name: words.SHOW_MORE_TRADES }));

      await waitFor(() => expect(rowsOf()).toHaveLength(2));
    });

    it('keeps the rows when a page cannot be read, says why in the words of its code, and the same button tries again', async () => {
      const user = userEvent.setup();
      const { route } = await renderSection({
        first: pageOf([sampleTradeRow(), sampleTradeRow()], 'cursor-1'),
      });
      route.mockRejectedValueOnce(new NetworkError());

      await user.click(screen.getByRole('button', { name: words.SHOW_MORE_TRADES }));

      expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeVisible();
      expect(rowsOf()).toHaveLength(2);
      const button = screen.getByRole('button', { name: words.SHOW_MORE_TRADES });
      expect(button).toHaveFocus();

      route.mockResolvedValueOnce(pageOf([sampleTradeRow(), sampleTradeRow()]));
      await user.click(button);

      await waitFor(() => expect(rowsOf()).toHaveLength(4));
      expect(screen.queryByText(NETWORK_ERROR_MESSAGE)).not.toBeInTheDocument();
    });
  });

  describe('a list that cannot be read', () => {
    it('says the list opens after the documents are accepted, with the link to them, and shows no row', async () => {
      await renderSection({ error: new ApiError(403, 'LEGAL_CONSENT_REQUIRED', 'x') });

      expect(screen.getByRole('heading', { level: 2, name: words.TRADES_HEADING })).toBeVisible();
      expect(screen.getByText(words.TRADES_FACTS)).toBeVisible();
      expect(screen.getByText(/רשימת הפקודות של הבוט נפתחת אחרי אישור המסמכים/)).toBeVisible();
      expect(screen.getByRole('link', { name: 'לאישור המסמכים' })).toHaveAttribute(
        'href',
        '/legal/accept',
      );
      expect(screen.queryByRole('list')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'נסו שוב' })).not.toBeInTheDocument();
    });

    it('shows the card of the error (the one every page that did not load shows) with no orange button and no server text, and keeps the heading and the sentence', async () => {
      await renderSection({
        error: new ApiError(500, 'INTERNAL_ERROR', 'MongoServerError: secret'),
      });

      expect(screen.getByRole('heading', { level: 2, name: words.TRADES_HEADING })).toBeVisible();
      expect(screen.getByText(words.TRADES_FACTS)).toBeVisible();
      expect(screen.getByRole('alert')).toBeVisible();
      expect(document.querySelector('[data-load-error]')).not.toBeNull();
      expect(document.body.textContent).not.toContain('MongoServerError');
      expect(screen.queryByRole('list')).not.toBeInTheDocument();
      // The page may have an orange button of its own (a decision that waits), so the card's is not orange.
      expect(screen.getByRole('button', { name: /נסו שוב/ }).className).not.toMatch(/\bbg-cta\b/);
    });

    it('tries again from the loading state and moves the focus to the heading, because the button that was pressed leaves', async () => {
      const user = userEvent.setup();
      const { route } = await renderSection({ error: new NetworkError() });
      route.mockResolvedValueOnce(pageOf([sampleTradeRow()]));

      await user.click(screen.getByRole('button', { name: /נסו שוב/ }));

      expect(screen.getByRole('heading', { level: 2, name: words.TRADES_HEADING })).toHaveFocus();
      await waitFor(() => expect(rowsOf()).toHaveLength(1));
      expect(route).toHaveBeenCalledTimes(2);
    });
  });

  describe('another bot', () => {
    it('drops an answer that comes back for the bot the section has left, so its rows never stand under the other', async () => {
      const slow = pending<BotTradesPage>();
      const botTradesClient = createFakeBotTradesClient();
      botTradesClient.forBot.mockImplementation((id) =>
        id === 'bot-a'
          ? slow.promise
          : Promise.resolve(pageOf([sampleTradeRow({ symbol: 'BBBUSDT' })])),
      );
      const user = userEvent.setup();
      const Switcher = () => {
        const [id, setId] = useState('bot-a');
        return (
          <>
            <button onClick={() => setId('bot-b')}>switch</button>
            <BotTradesSection connectionId={id} />
          </>
        );
      };
      renderApp(<Switcher />, { botTradesClient });

      await user.click(screen.getByRole('button', { name: 'switch' }));
      await waitFor(() => expect(rowsOf()).toHaveLength(1));
      await act(async () => {
        slow.resolve(pageOf([sampleTradeRow({ symbol: 'AAAUSDT' })]));
      });

      expect(screen.getByText('BBBUSDT')).toBeVisible();
      expect(screen.queryByText('AAAUSDT')).not.toBeInTheDocument();
    });
  });
});
