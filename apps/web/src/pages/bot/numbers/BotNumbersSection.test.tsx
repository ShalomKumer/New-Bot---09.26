import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BotNumbers } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../../api/http.js';
import * as words from '../../../lib/bot-numbers/numbersWords.js';
import {
  createFakeBotNumbersClient,
  sampleBotNumbers,
  sampleCounts,
} from '../../../test/fakeBotNumbersClient.js';
import { waitForLoaded } from '../../../test/loading.js';
import { renderApp } from '../../../test/render.js';
import { BotNumbersSection } from './BotNumbersSection.js';

const ID = 'conn-1';
const READ_AT = '2026-12-05T10:00:00.000Z';

/** A bot that bought, sold once at a gain, and holds some of the coin it bought afterwards. */
const traded = (overrides: Partial<BotNumbers> = {}): BotNumbers =>
  sampleBotNumbers({
    balance: { asset: 'USDT', free: '1234.5', readAt: READ_AT, lastReadFailed: false },
    trades: sampleCounts({ confirmedBuys: 2, confirmedSells: 1 }),
    results: [{ quoteAsset: 'USDT', closedResult: '12.3', closedSells: 1 }],
    openPositions: [
      {
        symbol: 'BTCUSDT',
        baseAsset: 'BTC',
        quoteAsset: 'USDT',
        quantity: '0.01500000',
        cost: '640.123',
      },
    ],
    ...overrides,
  });

const renderSection = async ({
  numbers = sampleBotNumbers(),
  running = true,
  error,
}: {
  numbers?: BotNumbers;
  running?: boolean;
  /** The numbers cannot be read: the API answers with this. */
  error?: unknown;
} = {}) => {
  const botNumbersClient = createFakeBotNumbersClient();
  if (error === undefined) botNumbersClient.forBot.mockResolvedValue(numbers);
  else botNumbersClient.forBot.mockRejectedValue(error);
  const view = renderApp(<BotNumbersSection connectionId={ID} running={running} />, {
    botNumbersClient,
  });
  await waitForLoaded();
  return { botNumbersClient, ...view };
};

/** The card whose label is `label`. */
const cardOf = (label: string): HTMLElement => screen.getByText(label).closest('li') as HTMLElement;

describe('BotNumbersSection - the numbers of one bot', () => {
  describe('a bot that has not done anything yet', () => {
    it('says "not yet" in words on every card and shows no zero: nothing has happened is not a result of nothing', async () => {
      const { container } = await renderSection();

      expect(screen.getByRole('heading', { level: 2, name: 'המספרים של הבוט' })).toBeVisible();
      const list = screen.getByRole('list', { name: words.NUMBERS_LIST_LABEL });
      expect(within(list).getAllByRole('listitem')).toHaveLength(4);
      expect(within(cardOf('יתרה בתת־החשבון')).getByText('אין עדיין')).toBeVisible();
      expect(within(cardOf('תוצאה סגורה')).getByText('אין עדיין')).toBeVisible();
      expect(within(cardOf('עסקאות')).getByText('אין עדיין')).toBeVisible();
      expect(within(cardOf('פוזיציה פתוחה')).getByText('אין')).toBeVisible();
      // No figure at all: not "0", not "0.00".
      expect(container.querySelector('.num')).toBeNull();
    });

    it('says what makes each number, so the words are never alone', async () => {
      await renderSection();

      expect(screen.getByText(words.BALANCE_NOT_READ_YET)).toBeVisible();
      expect(screen.getByText(words.RESULT_NOT_YET)).toBeVisible();
      expect(screen.getByText(words.TRADES_ONLY_CONFIRMED)).toBeVisible();
      expect(screen.getByText(words.POSITION_NONE_NOTE)).toBeVisible();
    });

    it('says the balance is not read while the bot is off', async () => {
      await renderSection({ running: false });

      expect(screen.getByText(words.BALANCE_NOT_READ_WHILE_OFF)).toBeVisible();
      expect(screen.queryByText(words.BALANCE_NOT_READ_YET)).not.toBeInTheDocument();
    });
  });

  describe('a bot that traded', () => {
    it('shows the balance with its coin and the moment the exchange was asked', async () => {
      const { container } = await renderSection({ numbers: traded() });

      const card = cardOf('יתרה בתת־החשבון');
      expect(within(card).getByText('1,234.50 USDT')).toBeVisible();
      expect(card).toHaveTextContent('נקראה מהבורסה ב־');
      expect(container.querySelector(`time[datetime="${READ_AT}"]`)).toBeInTheDocument();
      expect(card).toHaveTextContent(words.BALANCE_IS_FREE);
      expect(card).not.toHaveClass('border-ink');
    });

    it('a balance of nothing is a reading and shows as zero, never as "not yet"', async () => {
      await renderSection({
        numbers: traded({
          balance: { asset: 'USDT', free: '0', readAt: READ_AT, lastReadFailed: false },
        }),
      });

      const card = cardOf('יתרה בתת־החשבון');
      expect(within(card).getByText('0.00 USDT')).toBeVisible();
      expect(card).not.toHaveTextContent('אין עדיין');
    });

    it('shows a gain in `up` with its arrow, sign and word', async () => {
      await renderSection({ numbers: traded() });

      const card = cardOf('תוצאה סגורה');
      expect(within(card).getByText('+12.30 USDT')).toBeVisible();
      expect(within(card).getByText('רווח')).toBeVisible();
      expect(card.querySelector('.text-up')).toBeInTheDocument();
      expect(card).toHaveTextContent('מכירה סגורה אחת, אחרי עמלות.');
      expect(card).toHaveTextContent(words.RESULT_LEAVES_OPEN_OUT);
    });

    it('shows a loss in `down` with a real minus, and zero as neither', async () => {
      await renderSection({
        numbers: traded({
          results: [{ quoteAsset: 'USDT', closedResult: '-3.2', closedSells: 2 }],
        }),
      });

      const loss = cardOf('תוצאה סגורה');
      expect(within(loss).getByText('−3.20 USDT')).toBeVisible();
      expect(within(loss).getByText('הפסד')).toBeVisible();
      expect(loss.querySelector('.text-down')).toBeInTheDocument();
      expect(loss).toHaveTextContent('2 מכירות סגורות, אחרי עמלות.');
    });

    it('shows a result of zero as zero, with words of its own', async () => {
      await renderSection({
        numbers: traded({ results: [{ quoteAsset: 'USDT', closedResult: '0', closedSells: 1 }] }),
      });

      const card = cardOf('תוצאה סגורה');
      expect(within(card).getByText('ללא רווח או הפסד')).toBeVisible();
      expect(card.querySelector('.text-up, .text-down')).toBeNull();
    });

    it('a coin that has not closed a sell has no result - the words, not 0', async () => {
      await renderSection({
        numbers: traded({ results: [{ quoteAsset: 'USDT', closedResult: null, closedSells: 0 }] }),
      });

      const card = cardOf('תוצאה סגורה');
      expect(within(card).getByText('אין עדיין')).toBeVisible();
      expect(card).toHaveTextContent(words.RESULT_NOT_YET);
    });

    it('names the coin that has not closed a sell, beside the coin that has: a "not yet" never has no coin', async () => {
      await renderSection({
        numbers: traded({
          results: [
            { quoteAsset: 'USDT', closedResult: '10', closedSells: 1 },
            { quoteAsset: 'USDC', closedResult: null, closedSells: 0 },
          ],
        }),
      });

      const card = cardOf('תוצאה סגורה');
      expect(within(card).getByText('אין עדיין')).toBeVisible();
      expect(card).toHaveTextContent(words.noClosedSellNote('USDC'));
      expect(card).toHaveTextContent('ב־USDT: מכירה סגורה אחת');
    });

    it('keeps the results of two coins apart and names each: they are never added', async () => {
      await renderSection({
        numbers: traded({
          results: [
            { quoteAsset: 'USDT', closedResult: '10', closedSells: 1 },
            { quoteAsset: 'BTC', closedResult: '-0.001', closedSells: 3 },
          ],
        }),
      });

      const card = cardOf('תוצאה סגורה');
      expect(within(card).getByText('+10.00 USDT')).toBeVisible();
      expect(within(card).getByText('−0.00100000 BTC')).toBeVisible();
      expect(card).toHaveTextContent('ב־USDT: מכירה סגורה אחת');
      expect(card).toHaveTextContent('ב־BTC: 3 מכירות סגורות');
    });

    it('counts the confirmed orders, and says what became of the others in their own words', async () => {
      await renderSection({
        numbers: traded({
          trades: sampleCounts({
            confirmedBuys: 2,
            confirmedSells: 1,
            didNotTrade: 3,
            waiting: 1,
          }),
        }),
      });

      const card = cardOf('עסקאות');
      expect(within(card).getByText('3')).toHaveClass('num');
      expect(card).toHaveTextContent('2 קניות · מכירה אחת');
      expect(card).toHaveTextContent('3 הוראות לא בוצעו');
      expect(card).toHaveTextContent('הוראה אחת עדיין ממתינה.');
    });

    it('shows what is held with its cost, never a value today', async () => {
      await renderSection({ numbers: traded() });

      const card = cardOf('פוזיציה פתוחה');
      expect(within(card).getByText('0.015 BTC')).toBeVisible();
      expect(card).toHaveTextContent('עלות: 640.12 USDT');
      expect(card).toHaveTextContent(words.POSITION_COST_INCLUDES_FEES);
    });
  });

  describe('when the balance may be old', () => {
    it('says the last try failed, with the dark edge of a card that needs a look', async () => {
      await renderSection({
        numbers: traded({
          balance: { asset: 'USDT', free: '10', readAt: READ_AT, lastReadFailed: true },
        }),
      });

      const card = cardOf('יתרה בתת־החשבון');
      expect(card).toHaveTextContent(words.BALANCE_LAST_TRY_FAILED);
      expect(card).toHaveClass('border-2', 'border-ink');
    });

    it('says a bot that is off does not refresh its balance, which can be older than its last trade', async () => {
      await renderSection({ numbers: traded(), running: false });

      expect(cardOf('יתרה בתת־החשבון')).toHaveTextContent(words.BALANCE_NOT_REFRESHED);
    });
  });

  describe('an order that was sent and never confirmed (ADR-12, known limit 6)', () => {
    it('shows a notice beside the result and the position, in words that say they may be off - and never "failed"', async () => {
      await renderSection({
        numbers: traded({
          trades: sampleCounts({ confirmedBuys: 2, confirmedSells: 1, unconfirmed: 2 }),
        }),
      });

      const notice = screen.getByText(/שלחנו לבורסה 2 הוראות/);
      expect(notice).toHaveTextContent('עלולים להיות לא מדויקים');
      expect(notice.textContent).not.toMatch(/נכשל/);
      // The two cards it qualifies point at it, so a screen reader reads it with them.
      const noticeId = notice.closest('[id]')?.id;
      expect(noticeId).toBe('bot-numbers-unconfirmed');
      expect(cardOf('תוצאה סגורה')).toHaveAttribute('aria-describedby', noticeId);
      expect(cardOf('פוזיציה פתוחה')).toHaveAttribute('aria-describedby', noticeId);
      // The trades card says the count in its own words, apart from "did not trade".
      expect(cardOf('עסקאות')).toHaveTextContent('2 הוראות נשלחו לבורסה ולא אושרו.');
      expect(cardOf('עסקאות')).not.toHaveTextContent('לא בוצעו');
    });

    it('says it in the singular for one order', async () => {
      await renderSection({ numbers: traded({ trades: sampleCounts({ unconfirmed: 1 }) }) });

      expect(screen.getByText(/שלחנו לבורסה הוראה אחת/)).toHaveTextContent('מה עלה בגורלה');
    });

    it('shows no notice, and points nowhere, when there is no such order', async () => {
      await renderSection({ numbers: traded() });

      expect(screen.queryByText(/שלחנו לבורסה/)).not.toBeInTheDocument();
      expect(cardOf('תוצאה סגורה')).not.toHaveAttribute('aria-describedby');
      expect(cardOf('פוזיציה פתוחה')).not.toHaveAttribute('aria-describedby');
    });
  });

  describe('what the numbers leave out', () => {
    it('shows coin sold beyond what the bot recorded buying apart from the result, and never says "deposited"', async () => {
      const { container } = await renderSection({
        numbers: traded({ beyondRecorded: [{ asset: 'BTC', amount: '0.002' }] }),
      });

      const note = screen.getByText(/מעבר למה שהבוט רשם שקנה/);
      expect(note).toHaveTextContent('נמכרו 0.002 BTC מעבר למה שהבוט רשם שקנה.');
      expect(note).toHaveTextContent('אינו חלק מהתוצאה');
      expect(container.textContent).not.toMatch(/הפקד/);
    });

    it('says a commission in a third coin is not in the result, and how much it was', async () => {
      await renderSection({
        numbers: traded({ commissionsLeftOut: [{ asset: 'BNB', amount: '0.01' }] }),
      });

      expect(screen.getByText(/עמלות של/)).toHaveTextContent(
        'עמלות של 0.01 BNB שולמו במטבע שאינו אחד משני המטבעות של הזוג. לא המרנו אותן, ולכן הן אינן בתוצאה.',
      );
    });

    it('says how many confirmed orders the numbers could not use', async () => {
      await renderSection({ numbers: traded({ ordersLeftOut: 1 }) });

      expect(screen.getByText(/הוראה מאושרת אחת לא נכללה/)).toBeVisible();
    });

    it('says when the numbers are as of and that the rounding is for display only, always', async () => {
      await renderSection();

      expect(screen.getByText(words.NUMBERS_AS_OF)).toBeVisible();
    });
  });

  describe('the network', () => {
    it('says testnet is play money', async () => {
      await renderSection({ numbers: traded({ network: 'testnet' }) });

      expect(screen.getByText('רשת ניסיון, כסף לא אמיתי')).toBeVisible();
    });

    it('says real money is real money', async () => {
      await renderSection({ numbers: traded({ network: 'mainnet' }) });

      expect(screen.getByText('כסף אמיתי')).toBeVisible();
    });
  });

  describe('what the page never says', () => {
    it('prints no percent, anywhere', async () => {
      const { container } = await renderSection({
        numbers: traded({
          trades: sampleCounts({ confirmedBuys: 2, confirmedSells: 1, unconfirmed: 1 }),
          beyondRecorded: [{ asset: 'BTC', amount: '0.002' }],
          commissionsLeftOut: [{ asset: 'BNB', amount: '0.01' }],
          ordersLeftOut: 2,
        }),
      });

      expect(container.textContent).not.toContain('%');
    });

    it('has no sentence that claims a percent, a deposit, or a failure for an order it does not know the outcome of', () => {
      const sentences = [
        ...Object.values(words).flatMap((value) => (typeof value === 'string' ? [value] : [])),
        ...Object.values(words.NETWORK_WORDS),
        words.unconfirmedNotice(1),
        words.unconfirmedNotice(4),
        words.unconfirmedCountNote(1),
        words.unconfirmedCountNote(4),
        words.buysAndSells(1, 2),
        words.didNotTradeNote(1),
        words.didNotTradeNote(4),
        words.waitingNote(4),
        words.ordersLeftOutNote(1),
        words.ordersLeftOutNote(4),
        words.closedSellsNote(1, null),
        words.closedSellsNote(3, 'USDT'),
        words.noClosedSellNote('USDC'),
        // The home's totals say the same things about the same numbers.
        words.networkHeading('testnet', 1),
        words.networkHeading('mainnet', 4),
        words.networkListLabel('mainnet'),
        words.balanceSumNote(1, null),
        words.balanceSumNote(4, 'USDT'),
        words.balancesPartialNote(1),
        words.balancesPartialNote(4),
      ];

      for (const sentence of sentences) {
        expect(sentence).not.toContain('%');
        expect(sentence).not.toMatch(/הפקד/);
        expect(sentence).not.toMatch(/אחוז/);
      }
      // An order whose outcome is unknown "may have traded": it is never called failed or did-not-trade.
      for (const sentence of [
        words.unconfirmedNotice(1),
        words.unconfirmedNotice(4),
        words.unconfirmedCountNote(1),
        words.unconfirmedCountNote(4),
      ]) {
        expect(sentence).not.toMatch(/נכשל|לא בוצע|נדחת|נדחו/);
      }
    });
  });

  describe('when the numbers cannot be shown', () => {
    it('shows a spinner while they are on the way, under a heading that is already there', async () => {
      const botNumbersClient = createFakeBotNumbersClient();
      botNumbersClient.forBot.mockReturnValue(new Promise(() => undefined));
      renderApp(<BotNumbersSection connectionId={ID} running />, { botNumbersClient });

      expect(screen.getByRole('heading', { level: 2, name: 'המספרים של הבוט' })).toBeVisible();
      expect(screen.getByRole('status')).toBeInTheDocument();
    });

    it('asks only for this bot, once', async () => {
      const { botNumbersClient } = await renderSection({ numbers: traded() });

      expect(botNumbersClient.forBot).toHaveBeenCalledTimes(1);
      expect(botNumbersClient.forBot).toHaveBeenCalledWith(ID);
      expect(botNumbersClient.forPerson).not.toHaveBeenCalled();
    });

    it('says the numbers open after the documents are accepted, with the link to them, and shows no card', async () => {
      await renderSection({
        error: new ApiError(403, 'LEGAL_CONSENT_REQUIRED', 'x'),
      });

      expect(screen.getByText(/המספרים של הבוט נפתחים אחרי אישור המסמכים/)).toBeVisible();
      expect(screen.getByRole('link', { name: 'לאישור המסמכים' })).toHaveAttribute(
        'href',
        '/legal/accept',
      );
      expect(
        screen.queryByRole('list', { name: words.NUMBERS_LIST_LABEL }),
      ).not.toBeInTheDocument();
    });

    it('shows the card of the error with words chosen by its code, offers a retry, and puts the focus on the heading when it is used', async () => {
      const user = userEvent.setup();
      const { botNumbersClient } = await renderSection({ error: new NetworkError() });

      expect(screen.getByRole('alert')).toBeVisible();
      expect(
        screen.queryByRole('list', { name: words.NUMBERS_LIST_LABEL }),
      ).not.toBeInTheDocument();
      // The page may have an orange button of its own (a decision that waits), so the card's is not orange.
      const retry = screen.getByRole('button', { name: /נסו שוב/ });
      expect(retry.className).not.toMatch(/\bbg-cta\b/);

      botNumbersClient.forBot.mockResolvedValue(traded());
      await user.click(retry);

      expect(screen.getByRole('heading', { level: 2, name: 'המספרים של הבוט' })).toHaveFocus();
      await waitFor(() =>
        expect(screen.getByRole('list', { name: words.NUMBERS_LIST_LABEL })).toBeVisible(),
      );
      expect(botNumbersClient.forBot).toHaveBeenCalledTimes(2);
    });

    it('never shows the text of the server’s error', async () => {
      await renderSection({
        error: new ApiError(500, 'INTERNAL_ERROR', 'MongoServerError: secret'),
      });

      expect(screen.queryByText(/MongoServerError|secret/)).not.toBeInTheDocument();
    });
  });
});
