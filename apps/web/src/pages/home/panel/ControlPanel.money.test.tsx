import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { NetworkTotals } from '@app/shared';
import { describe, expect, it } from 'vitest';
import type { Connection } from '../../../api/botsClient.js';
import { ApiError, NetworkError } from '../../../api/http.js';
import * as words from '../../../lib/bot-numbers/numbersWords.js';
import { botOf } from '../../../test/everyBot.js';
import {
  createFakeBotNumbersClient,
  sampleCounts,
  sampleNetworkTotals,
  samplePersonNumbers,
} from '../../../test/fakeBotNumbersClient.js';
import { createFakeBotsClient } from '../../../test/fakeBotsClient.js';
import { waitForLoaded } from '../../../test/loading.js';
import { renderApp } from '../../../test/render.js';
import { ControlPanel, type ControlPanelProps } from './ControlPanel.js';

const READ_AT = '2026-12-05T10:00:00.000Z';
const OLDER_READ_AT = '2026-12-04T08:30:00.000Z';

const BOT: Connection = { ...botOf('active', 'active', true), id: 'c1' };

type Totals = Parameters<typeof samplePersonNumbers>[0];

/** The person whose bots are on these networks. */
const onNetworks = (...networks: NetworkTotals[]): Totals => ({ totals: { networks } });

const renderPanel = async ({
  bots = [BOT],
  numbers = onNetworks(sampleNetworkTotals()),
  error,
  never = false,
  ...props
}: {
  bots?: readonly Connection[];
  numbers?: Totals;
  /** The totals cannot be read: the API answers with this. */
  error?: unknown;
  /** The totals never arrive. */
  never?: boolean;
} & Partial<ControlPanelProps> = {}) => {
  const botsClient = createFakeBotsClient();
  botsClient.listConnections.mockResolvedValue([...bots]);
  const botNumbersClient = createFakeBotNumbersClient();
  if (never) botNumbersClient.forPerson.mockReturnValue(new Promise(() => undefined));
  else if (error !== undefined) botNumbersClient.forPerson.mockRejectedValue(error);
  else botNumbersClient.forPerson.mockResolvedValue(samplePersonNumbers(numbers));
  const view = renderApp(<ControlPanel displayName="נועה" documentsPending={false} {...props} />, {
    botsClient,
    botNumbersClient,
  });
  // A load that never ends is not waited for: the test looks at what stands while it waits.
  if (!never) await waitForLoaded();
  return { botsClient, botNumbersClient, ...view };
};

/** The block of one network: its section, named by its heading. */
const blockOf = (network: NetworkTotals['network'], bots: number): HTMLElement =>
  screen.getByRole('region', { name: words.networkHeading(network, bots) });

/** The card whose label is `label`, inside a block. */
const cardIn = (block: HTMLElement, label: string): HTMLElement =>
  within(block).getByText(label).closest('li') as HTMLElement;

const MONEY_HEADING = { level: 2, name: words.HOME_NUMBERS_HEADING } as const;

describe('ControlPanel - the money row (docs/design/data-pages.md, "The home: the money row")', () => {
  describe('who gets a row', () => {
    it('shows no row and asks for nothing when the person has no bots', async () => {
      const { botNumbersClient } = await renderPanel({ bots: [] });

      await screen.findByRole('heading', { level: 2, name: 'הבוטים שלי' });
      expect(screen.queryByRole('heading', MONEY_HEADING)).not.toBeInTheDocument();
      expect(botNumbersClient.forPerson).not.toHaveBeenCalled();
    });

    it('asks for nothing while the documents wait: the numbers are closed until they are accepted', async () => {
      const { botNumbersClient } = await renderPanel({ documentsPending: true });

      await screen.findByRole('heading', { level: 2, name: 'הבוטים שלי' });
      expect(screen.queryByRole('heading', MONEY_HEADING)).not.toBeInTheDocument();
      expect(botNumbersClient.forPerson).not.toHaveBeenCalled();
    });

    it('shows no row, and no empty heading, when the API says the person has no network to count', async () => {
      await renderPanel({ numbers: onNetworks() });

      expect(screen.queryByRole('heading', MONEY_HEADING)).not.toBeInTheDocument();
    });

    it('shows nothing, and no second note, when the API says the documents are not accepted', async () => {
      await renderPanel({ error: new ApiError(403, 'LEGAL_CONSENT_REQUIRED', 'server words') });

      expect(screen.queryByRole('heading', MONEY_HEADING)).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('asks once, for the person, and shows the row under the four counters and above the bots', async () => {
      const { botNumbersClient } = await renderPanel();

      const row = await screen.findByRole('heading', MONEY_HEADING);
      expect(botNumbersClient.forPerson).toHaveBeenCalledTimes(1);
      const counters = screen.getByRole('list', { name: 'סיכום הבוטים' });
      const bots = screen.getByRole('heading', { level: 2, name: 'הבוטים שלי' });
      expect(counters.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(row.compareDocumentPosition(bots) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('shows a spinner under its heading while the totals are on the way', async () => {
      await renderPanel({ never: true });

      expect(await screen.findByRole('heading', MONEY_HEADING)).toBeVisible();
      await waitFor(() =>
        expect(screen.getByText('טוען', { selector: '[role="status"]' })).toBeInTheDocument(),
      );
      expect(
        screen.queryByRole('list', { name: words.networkListLabel('testnet') }),
      ).not.toBeInTheDocument();
    });
  });

  describe('bots that have not done anything yet', () => {
    it('says "not yet" in words on the three cards and shows no figure: nothing has happened is not a result of nothing', async () => {
      await renderPanel();

      const block = await screen.findByRole('region', {
        name: words.networkHeading('testnet', 1),
      });
      expect(within(block).getAllByRole('listitem')).toHaveLength(3);
      for (const label of [words.BALANCES_LABEL, words.RESULT_LABEL, words.TRADES_LABEL]) {
        expect(within(cardIn(block, label)).getByText('אין עדיין')).toBeVisible();
      }
      expect(block.querySelector('.num')).toBeNull();
      expect(within(block).getByText(words.BALANCES_NONE_READ)).toBeVisible();
      expect(within(block).getByText(words.RESULT_NOT_YET)).toBeVisible();
    });
  });

  describe('the balance of all the bots of a network', () => {
    it('adds the free amounts of one coin, says how many bots it is made of and when the oldest reading was', async () => {
      const { container } = await renderPanel({
        numbers: onNetworks(
          sampleNetworkTotals({
            bots: 2,
            botsWithoutBalance: 0,
            balances: [{ asset: 'USDT', free: '2469', bots: 2, oldestReadAt: OLDER_READ_AT }],
          }),
        ),
      });

      const card = cardIn(
        await screen.findByRole('region', { name: words.networkHeading('testnet', 2) }),
        words.BALANCES_LABEL,
      );
      expect(within(card).getByText('2,469.00 USDT')).toBeVisible();
      expect(card).toHaveTextContent('סכום היתרות של 2 בוטים.');
      expect(card).toHaveTextContent(words.BALANCE_SUM_OLDEST_AT);
      expect(container.querySelector(`time[datetime="${OLDER_READ_AT}"]`)).toBeInTheDocument();
      expect(card).toHaveTextContent(words.BALANCE_IS_FREE);
      expect(card).not.toHaveClass('border-ink');
    });

    it('says the sum is partial, aloud and with the dark edge, when some bots were never read', async () => {
      await renderPanel({
        numbers: onNetworks(
          sampleNetworkTotals({
            bots: 3,
            botsWithoutBalance: 2,
            balances: [{ asset: 'USDT', free: '100', bots: 1, oldestReadAt: READ_AT }],
          }),
        ),
      });

      const card = cardIn(
        await screen.findByRole('region', { name: words.networkHeading('testnet', 3) }),
        words.BALANCES_LABEL,
      );
      expect(card).toHaveTextContent('היתרה של בוט אחד.');
      expect(card).toHaveTextContent(words.balancesPartialNote(2));
      expect(card).toHaveClass('border-2', 'border-ink');
    });

    it('keeps two coins apart, naming each: they are never added', async () => {
      await renderPanel({
        numbers: onNetworks(
          sampleNetworkTotals({
            bots: 2,
            botsWithoutBalance: 0,
            balances: [
              { asset: 'USDT', free: '50', bots: 1, oldestReadAt: READ_AT },
              { asset: 'USDC', free: '70.5', bots: 1, oldestReadAt: READ_AT },
            ],
          }),
        ),
      });

      const card = cardIn(
        await screen.findByRole('region', { name: words.networkHeading('testnet', 2) }),
        words.BALANCES_LABEL,
      );
      expect(within(card).getByText('50.00 USDT')).toBeVisible();
      expect(within(card).getByText('70.50 USDC')).toBeVisible();
      expect(card).toHaveTextContent('ב־USDT: היתרה של בוט אחד.');
      expect(card).toHaveTextContent('ב־USDC: היתרה של בוט אחד.');
    });
  });

  describe('the closed result and the trades', () => {
    it('shows the result of the closed sells with its arrow, sign and word, and the confirmed orders', async () => {
      await renderPanel({
        numbers: onNetworks(
          sampleNetworkTotals({
            bots: 2,
            results: [{ quoteAsset: 'USDT', closedResult: '12.3', closedSells: 3 }],
            trades: sampleCounts({ confirmedBuys: 4, confirmedSells: 3 }),
          }),
        ),
      });

      const block = await screen.findByRole('region', { name: words.networkHeading('testnet', 2) });
      const result = cardIn(block, words.RESULT_LABEL);
      expect(within(result).getByText('+12.30 USDT')).toBeVisible();
      expect(within(result).getByText('רווח')).toBeVisible();
      expect(result.querySelector('.text-up')).toBeInTheDocument();
      expect(result).toHaveTextContent('3 מכירות סגורות, אחרי עמלות.');
      expect(result).toHaveTextContent(words.RESULT_LEAVES_OPEN_OUT);
      const trades = cardIn(block, words.TRADES_LABEL);
      expect(within(trades).getByText('7')).toBeVisible();
      expect(trades).toHaveTextContent('4 קניות · 3 מכירות');
    });

    it('shows a loss in `down` with a real minus', async () => {
      await renderPanel({
        numbers: onNetworks(
          sampleNetworkTotals({
            results: [{ quoteAsset: 'USDT', closedResult: '-3.2', closedSells: 1 }],
          }),
        ),
      });

      const result = cardIn(
        await screen.findByRole('region', { name: words.networkHeading('testnet', 1) }),
        words.RESULT_LABEL,
      );
      expect(within(result).getByText('−3.20 USDT')).toBeVisible();
      expect(within(result).getByText('הפסד')).toBeVisible();
      expect(result.querySelector('.text-down')).toBeInTheDocument();
    });
  });

  describe('testnet and real money', () => {
    it('are two blocks, each with its own numbers and its own bot count, and never one sum', async () => {
      await renderPanel({
        numbers: onNetworks(
          sampleNetworkTotals({
            network: 'testnet',
            bots: 2,
            botsWithoutBalance: 0,
            balances: [{ asset: 'USDT', free: '1000', bots: 2, oldestReadAt: READ_AT }],
          }),
          sampleNetworkTotals({
            network: 'mainnet',
            bots: 1,
            botsWithoutBalance: 0,
            balances: [{ asset: 'USDT', free: '25', bots: 1, oldestReadAt: READ_AT }],
          }),
        ),
      });

      await screen.findByRole('heading', { level: 3, name: words.networkHeading('testnet', 2) });
      const testnet = blockOf('testnet', 2);
      const mainnet = blockOf('mainnet', 1);
      expect(within(testnet).getByText('1,000.00 USDT')).toBeVisible();
      expect(within(testnet).queryByText('25.00 USDT')).not.toBeInTheDocument();
      expect(within(mainnet).getByText('25.00 USDT')).toBeVisible();
      expect(mainnet).toHaveTextContent('כסף אמיתי');
      expect(testnet).toHaveTextContent('כסף לא אמיתי');
      expect(screen.queryByText('1,025.00 USDT')).not.toBeInTheDocument();
    });

    it('says once, for the whole row, that the networks are apart and the rounding is for display only', async () => {
      await renderPanel({
        numbers: onNetworks(
          sampleNetworkTotals({ network: 'testnet' }),
          sampleNetworkTotals({ network: 'mainnet' }),
        ),
      });

      await screen.findByRole('heading', MONEY_HEADING);
      expect(screen.getAllByText(words.HOME_NUMBERS_AS_OF)).toHaveLength(1);
    });
  });

  describe('what stands beside the numbers', () => {
    it('shows the notice about an order of unknown outcome in its own network, and the cards of that network point at it', async () => {
      await renderPanel({
        numbers: onNetworks(
          sampleNetworkTotals({
            network: 'testnet',
            trades: sampleCounts({ confirmedBuys: 1, unconfirmed: 2 }),
          }),
          sampleNetworkTotals({ network: 'mainnet' }),
        ),
      });

      await screen.findByRole('heading', MONEY_HEADING);
      const testnet = blockOf('testnet', 1);
      const mainnet = blockOf('mainnet', 1);
      const notice = within(testnet).getByText(/שלחנו לבורסה 2 הוראות/);
      expect(notice.textContent).not.toMatch(/נכשל/);
      const noticeId = notice.closest('[id]')?.id;
      expect(noticeId).toBe('home-numbers-unconfirmed-testnet');
      expect(cardIn(testnet, words.RESULT_LABEL)).toHaveAttribute('aria-describedby', noticeId);
      // The other network has no such order: no notice, and nothing points anywhere.
      expect(within(mainnet).queryByText(/שלחנו לבורסה/)).not.toBeInTheDocument();
      expect(cardIn(mainnet, words.RESULT_LABEL)).not.toHaveAttribute('aria-describedby');
    });

    it('says what the totals leave out, with the amounts, and never says "deposited"', async () => {
      await renderPanel({
        numbers: onNetworks(
          sampleNetworkTotals({
            beyondRecorded: [{ asset: 'BTC', amount: '0.002' }],
            commissionsLeftOut: [{ asset: 'BNB', amount: '0.01' }],
            ordersLeftOut: 2,
          }),
        ),
      });

      const block = await screen.findByRole('region', { name: words.networkHeading('testnet', 1) });
      expect(block).toHaveTextContent('נמכרו 0.002 BTC מעבר למה שהבוט רשם שקנה');
      expect(block).toHaveTextContent('עמלות של 0.01 BNB');
      expect(block).toHaveTextContent(words.ordersLeftOutNote(2));
      expect(block.textContent).not.toMatch(/הפקד/);
    });

    it('prints no percent, anywhere in the row', async () => {
      await renderPanel({
        numbers: onNetworks(
          sampleNetworkTotals({
            bots: 2,
            botsWithoutBalance: 0,
            balances: [{ asset: 'USDT', free: '1000', bots: 2, oldestReadAt: READ_AT }],
            results: [{ quoteAsset: 'USDT', closedResult: '12.3', closedSells: 3 }],
            trades: sampleCounts({ confirmedBuys: 4, confirmedSells: 3, unconfirmed: 1 }),
          }),
        ),
      });

      const row = (await screen.findByRole('heading', MONEY_HEADING)).closest(
        'section',
      ) as HTMLElement;
      expect(row.textContent).not.toContain('%');
      expect(row.textContent).not.toMatch(/אחוז/);
    });
  });

  describe('when the totals cannot be shown', () => {
    it('shows the card of the error with words chosen by its code, with no orange button, and the focus goes to the heading on a retry', async () => {
      const user = userEvent.setup();
      const { botNumbersClient } = await renderPanel({ error: new NetworkError() });

      expect(await screen.findByRole('alert')).toBeVisible();
      const retry = screen.getByRole('button', { name: /נסו שוב/ });
      // The page keeps its one filled button for something that is not an error of the numbers.
      expect(retry.className).not.toMatch(/\bbg-cta\b/);

      botNumbersClient.forPerson.mockResolvedValue(
        samplePersonNumbers(onNetworks(sampleNetworkTotals())),
      );
      await user.click(retry);

      expect(screen.getByRole('heading', MONEY_HEADING)).toHaveFocus();
      expect(
        await screen.findByRole('region', { name: words.networkHeading('testnet', 1) }),
      ).toBeVisible();
      expect(botNumbersClient.forPerson).toHaveBeenCalledTimes(2);
    });

    it('keeps the list of bots on the page whether or not the totals can be read', async () => {
      await renderPanel({ error: new NetworkError() });

      expect(
        await screen.findByRole('heading', { level: 3, name: BOT.bot?.name ?? '' }),
      ).toBeVisible();
    });

    it('never shows the text of the server’s error', async () => {
      await renderPanel({
        error: new ApiError(500, 'INTERNAL_ERROR', 'MongoServerError: secret'),
      });

      await screen.findByRole('alert');
      expect(screen.queryByText(/MongoServerError|secret/)).not.toBeInTheDocument();
    });
  });
});
