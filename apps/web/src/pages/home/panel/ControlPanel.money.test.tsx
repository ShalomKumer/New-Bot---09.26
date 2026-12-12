import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BotNumbersEntry } from '@app/shared';
import { describe, expect, it } from 'vitest';
import type { Connection } from '../../../api/botsClient.js';
import { ApiError, NetworkError } from '../../../api/http.js';
import { botOf } from '../../../test/everyBot.js';
import { createFakeAuthClient, sampleUser } from '../../../test/fakeAuthClient.js';
import {
  createFakeBotNumbersClient,
  sampleBotNumbers,
  sampleCounts,
  sampleNetworkTotals,
  samplePersonNumbers,
} from '../../../test/fakeBotNumbersClient.js';
import { createFakeBotsClient } from '../../../test/fakeBotsClient.js';
import { waitForLoaded } from '../../../test/loading.js';
import { renderApp } from '../../../test/render.js';
import { HOME_EMPTY_LINE } from '../../../home/panelContent.js';
import { ControlPanel, type ControlPanelProps } from './ControlPanel.js';

// The money of the signed-in home (2026-12-10, `docs/design/home.md`): real money only, the cards of the sums, the balance by bot, the
// state of the bots and a table. Every qualifier that the old row carried is still on the page (H1).

const READ_AT = '2026-12-05T10:00:00.000Z';

const named = (id: string, name: string): Connection => {
  const base = botOf('active', 'active', true);
  return {
    ...base,
    id,
    bot: base.bot === null ? null : { ...base.bot, name, symbol: 'ETHUSDT', timeframe: '4h' },
    account: { ...base.account, network: 'mainnet' as const, label: `תת-חשבון ${name}` },
  };
};

const ETH = named('c1', 'ETH סווינג');
const BTC = named('c2', 'BTC מגמה');

const position = (symbol: string, base: string, quantity: string, cost: string) => ({
  symbol,
  baseAsset: base,
  quoteAsset: 'USDT',
  quantity,
  cost,
});
const balance = (free: string) => ({
  asset: 'USDT',
  free,
  readAt: READ_AT,
  lastReadFailed: false,
});

/** Two bots on the real exchange with their own numbers, and the totals the server computed for them. */
const TWO_BOTS = {
  totals: {
    networks: [
      sampleNetworkTotals({
        network: 'mainnet',
        bots: 2,
        botsWithoutBalance: 0,
        balances: [{ asset: 'USDT', free: '752.40', bots: 2, oldestReadAt: READ_AT }],
        results: [{ quoteAsset: 'USDT', closedResult: '14.87', closedSells: 11 }],
        trades: sampleCounts({ confirmedBuys: 12, confirmedSells: 11 }),
      }),
    ],
  },
  bots: [
    {
      connectionId: 'c1',
      numbers: sampleBotNumbers({
        network: 'mainnet',
        balance: balance('512.40'),
        openPositions: [position('ETHUSDT', 'ETH', '0.12', '412.80')],
        results: [{ quoteAsset: 'USDT', closedResult: '18.62', closedSells: 7 }],
        trades: sampleCounts({ confirmedBuys: 7, confirmedSells: 7 }),
      }),
    },
    {
      connectionId: 'c2',
      numbers: sampleBotNumbers({
        network: 'mainnet',
        balance: balance('240.00'),
        openPositions: [position('BTCUSDT', 'BTC', '0.0015', '140.10')],
        results: [{ quoteAsset: 'USDT', closedResult: '-6.15', closedSells: 4 }],
        trades: sampleCounts({ confirmedBuys: 5, confirmedSells: 4 }),
      }),
    },
  ] satisfies BotNumbersEntry[],
};

type Numbers = Parameters<typeof samplePersonNumbers>[0];

const renderPanel = async ({
  bots = [ETH, BTC],
  numbers = TWO_BOTS,
  error,
  never = false,
  hideAmounts = false,
  ...props
}: {
  bots?: readonly Connection[];
  numbers?: Numbers;
  error?: unknown;
  never?: boolean;
  hideAmounts?: boolean;
} & Partial<ControlPanelProps> = {}) => {
  const botsClient = createFakeBotsClient();
  botsClient.listConnections.mockResolvedValue([...bots]);
  const botNumbersClient = createFakeBotNumbersClient();
  if (never) botNumbersClient.forPerson.mockReturnValue(new Promise(() => undefined));
  else if (error !== undefined) botNumbersClient.forPerson.mockRejectedValue(error);
  else botNumbersClient.forPerson.mockResolvedValue(samplePersonNumbers(numbers));
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ emailVerified: true, hideAmounts }));
  const view = renderApp(<ControlPanel displayName="נועה" documentsPending={false} {...props} />, {
    botsClient,
    botNumbersClient,
    client,
  });
  if (!never) await waitForLoaded();
  return { botsClient, botNumbersClient, client, ...view };
};

const MONEY_HEADING = { level: 2, name: 'הכסף בבוטים' } as const;
const table = () => screen.getByRole('table');
const rowOf = (name: string): HTMLElement =>
  within(table())
    .getAllByRole('row')
    .find((row) => row.textContent?.includes(name)) as HTMLElement;
const cardOf = (label: string | RegExp): HTMLElement =>
  screen.getByText(label, { selector: 'p' }).closest('li') as HTMLElement;

describe('ControlPanel - the money of the home: who gets it', () => {
  it('shows no money and asks for nothing when the person has no bots: the money heading is there with four empty figures, and no numbers are asked for', async () => {
    const { botNumbersClient } = await renderPanel({ bots: [] });

    await screen.findByRole('heading', { level: 2, name: 'הבוטים שלי' });
    expect(screen.getByRole('heading', MONEY_HEADING)).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(botNumbersClient.forPerson).not.toHaveBeenCalled();
  });

  it('counts, lists and sums real money only: a bot on the play market is not on this page', async () => {
    const play = {
      ...named('play1', 'בוט משחק'),
      account: { ...ETH.account, network: 'testnet' as const },
    };
    const { botNumbersClient } = await renderPanel({ bots: [play] });

    expect(await screen.findByText(HOME_EMPTY_LINE)).toBeVisible();
    // The empty home: the money drawn empty, no table of bots, and nothing asked of the server.
    expect(screen.getByRole('heading', MONEY_HEADING)).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('בוט משחק')).not.toBeInTheDocument();
    expect(botNumbersClient.forPerson).not.toHaveBeenCalled();
  });

  it('keeps a bot of the play market out of the counts and the table when the person has one of each', async () => {
    const play = {
      ...named('play1', 'בוט משחק'),
      account: { ...ETH.account, network: 'testnet' as const },
    };
    await renderPanel({ bots: [ETH, play] });

    expect(within(table()).queryByText('בוט משחק')).not.toBeInTheDocument();
    expect(within(table()).getAllByRole('row')).toHaveLength(2);
    const status = screen.getByRole('region', { name: 'מצב הבוטים' });
    expect(within(status).getByText('בוטים').closest('li')).toHaveTextContent('1');
  });

  it('asks for nothing while the documents wait, shows no money heading, and keeps the state of the bots', async () => {
    const { botNumbersClient } = await renderPanel({ documentsPending: true });

    await screen.findByRole('heading', { level: 2, name: 'הבוטים שלי' });
    expect(screen.queryByRole('heading', MONEY_HEADING)).not.toBeInTheDocument();
    expect(botNumbersClient.forPerson).not.toHaveBeenCalled();
    expect(screen.getByRole('region', { name: 'מצב הבוטים' })).toBeVisible();
  });

  it('shows no second note when the API says the documents are not accepted', async () => {
    await renderPanel({ error: new ApiError(403, 'LEGAL_CONSENT_REQUIRED', 'server words') });

    expect(screen.queryByRole('heading', MONEY_HEADING)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('asks once, for the person, and puts the money under the greeting and above the bots', async () => {
    const { botNumbersClient } = await renderPanel();

    const money = await screen.findByRole('heading', MONEY_HEADING);
    expect(botNumbersClient.forPerson).toHaveBeenCalledTimes(1);
    const bots = screen.getByRole('heading', { level: 2, name: 'הבוטים שלי' });
    expect(money.compareDocumentPosition(bots) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows a spinner under its heading while the numbers are on the way, and the rows say "נטען…" and not a figure', async () => {
    await renderPanel({ never: true });

    expect(await screen.findByRole('heading', MONEY_HEADING)).toBeVisible();
    await waitFor(() =>
      expect(screen.getByText('טוען', { selector: '[role="status"]' })).toBeInTheDocument(),
    );
    expect(await within(rowOf('ETH סווינג')).findAllByText('נטען…')).toHaveLength(4);
    expect(screen.getByRole('region', { name: 'מצב הבוטים' })).toBeVisible();
  });
});

describe('ControlPanel - the cards of the sums', () => {
  it('has four: the balance, what is held, the closed result and the trades', async () => {
    await renderPanel();

    const list = await screen.findByRole('list', {
      name: 'יתרה, פוזיציות פתוחות, תוצאה סגורה ועסקאות',
    });
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);
  });

  it('names the balance card by the bot with one bot, and by the number of bots with several', async () => {
    await renderPanel();
    expect(await screen.findByText('יתרה ב־2 בוטים')).toBeVisible();
  });

  it('names the balance card by the bot when there is one', async () => {
    await renderPanel({
      bots: [ETH],
      numbers: {
        totals: {
          networks: [
            sampleNetworkTotals({
              network: 'mainnet',
              bots: 1,
              botsWithoutBalance: 0,
              balances: [{ asset: 'USDT', free: '512.40', bots: 1, oldestReadAt: READ_AT }],
            }),
          ],
        },
        bots: [TWO_BOTS.bots[0]!],
      },
    });

    expect(await screen.findByText('יתרה בבוט "ETH סווינג"')).toBeVisible();
  });

  it('shows the balance the server added up, and when the oldest reading was', async () => {
    const { container } = await renderPanel();

    const card = cardOf('יתרה ב־2 בוטים');
    expect(within(card).getByText('752.40 USDT')).toBeVisible();
    expect(card).toHaveTextContent('הקריאה הישנה שבהן נעשתה ב־');
    expect(container.querySelector(`time[datetime="${READ_AT}"]`)).toBeInTheDocument();
  });

  it('adds the cost of what the bots hold exactly, per coin, and says that the value of the coin is not shown', async () => {
    await renderPanel();

    const card = cardOf('בפוזיציות פתוחות');
    expect(within(card).getByText('552.90 USDT')).toBeVisible();
    expect(card).toHaveTextContent('2 פוזיציות.');
    expect(card).toHaveTextContent('שווי המטבע היום אינו מוצג');
  });

  it('keeps two coins apart in the sum of what is held: each is a figure of its own, and each line of the note names its coin', async () => {
    const usdc = (symbol: string, cost: string) => ({
      symbol,
      baseAsset: 'BTC',
      quoteAsset: 'USDC',
      quantity: '0.1',
      cost,
    });
    await renderPanel({
      numbers: {
        ...TWO_BOTS,
        bots: [
          TWO_BOTS.bots[0]!,
          {
            connectionId: 'c2',
            numbers: { ...TWO_BOTS.bots[1]!.numbers, openPositions: [usdc('BTCUSDC', '10.5')] },
          },
        ],
      },
    });

    const card = cardOf('בפוזיציות פתוחות');
    expect(within(card).getByText('412.80 USDT')).toBeVisible();
    expect(within(card).getByText('10.50 USDC')).toBeVisible();
    expect(card).toHaveTextContent('USDT: פוזיציה אחת.');
    expect(card).toHaveTextContent('USDC: פוזיציה אחת.');
  });

  it('says "not yet" with its reason when no bot holds a coin, and never a zero', async () => {
    await renderPanel({
      numbers: {
        ...TWO_BOTS,
        bots: TWO_BOTS.bots.map((entry) => ({
          ...entry,
          numbers: { ...entry.numbers, openPositions: [] },
        })),
      },
    });

    const card = cardOf('בפוזיציות פתוחות');
    expect(within(card).getByText('אין עדיין')).toBeVisible();
    expect(card).toHaveTextContent('אף בוט לא מחזיק מטבע שקנה ועוד לא מכר.');
  });

  it('shows the closed result with its arrow, sign and word, and a loss as a loss', async () => {
    await renderPanel({
      numbers: {
        ...TWO_BOTS,
        totals: {
          networks: [
            sampleNetworkTotals({
              network: 'mainnet',
              bots: 2,
              balances: [],
              results: [{ quoteAsset: 'USDT', closedResult: '-3.2', closedSells: 2 }],
            }),
          ],
        },
      },
    });

    const card = cardOf('תוצאה סגורה');
    expect(within(card).getByText('−3.20 USDT')).toBeVisible();
    expect(within(card).getByText('הפסד')).toBeVisible();
  });

  it('keeps the notice of an order of unknown outcome, and the cards point at it', async () => {
    await renderPanel({
      numbers: {
        ...TWO_BOTS,
        totals: {
          networks: [
            sampleNetworkTotals({
              network: 'mainnet',
              bots: 2,
              trades: sampleCounts({ confirmedBuys: 1, unconfirmed: 1 }),
              balances: [{ asset: 'USDT', free: '752.40', bots: 2, oldestReadAt: READ_AT }],
              results: [{ quoteAsset: 'USDT', closedResult: '14.87', closedSells: 11 }],
            }),
          ],
        },
      },
    });

    await screen.findByText('יתרה ב־2 בוטים');
    const notice = document.getElementById('home-numbers-unconfirmed');
    expect(notice).not.toBeNull();
    expect(notice).toHaveTextContent('אין לנו אישור מה עלה בגורלה');
    expect(cardOf('תוצאה סגורה')).toHaveAttribute('aria-describedby', 'home-numbers-unconfirmed');
  });

  it('says what the totals leave out, with the amounts, and says the figures are rounded for display only', async () => {
    await renderPanel({
      numbers: {
        ...TWO_BOTS,
        totals: {
          networks: [
            sampleNetworkTotals({
              network: 'mainnet',
              bots: 2,
              balances: [{ asset: 'USDT', free: '752.40', bots: 2, oldestReadAt: READ_AT }],
              commissionsLeftOut: [{ asset: 'BNB', amount: '0.01' }],
              beyondRecorded: [{ asset: 'ETH', amount: '0.5' }],
              ordersLeftOut: 2,
            }),
          ],
        },
      },
    });

    expect(await screen.findByText(/עמלות של/)).toBeVisible();
    expect(
      screen.getByText(
        (_text, element) =>
          element?.tagName === 'P' &&
          /נמכרו.*מעבר למה שהבוט רשם שקנה/.test(element.textContent ?? ''),
      ),
    ).toBeVisible();
    expect(screen.getByText(/2 הוראות מאושרות לא נכללו|לא נכללו במספרים/)).toBeVisible();
    expect(screen.getByText(/הסכומים מעוגלים לתצוגה בלבד/)).toBeVisible();
  });

  it('says the sum is partial, aloud and with the dark edge, when some bots were never read', async () => {
    await renderPanel({
      numbers: {
        ...TWO_BOTS,
        totals: {
          networks: [
            sampleNetworkTotals({
              network: 'mainnet',
              bots: 2,
              botsWithoutBalance: 1,
              balances: [{ asset: 'USDT', free: '512.40', bots: 1, oldestReadAt: READ_AT }],
            }),
          ],
        },
      },
    });

    const card = cardOf('יתרה ב־2 בוטים');
    expect(card).toHaveClass('border-ink');
    expect(card).toHaveTextContent('יתרה של בוט אחד עוד לא נקראה, ולכן הסכום חלקי.');
  });

  it('shows no block of the play market even when the API sends one', async () => {
    await renderPanel({
      numbers: {
        ...TWO_BOTS,
        totals: {
          networks: [
            sampleNetworkTotals({
              network: 'testnet',
              bots: 1,
              balances: [{ asset: 'USDT', free: '9999.99', bots: 1, oldestReadAt: READ_AT }],
            }),
            ...TWO_BOTS.totals.networks,
          ],
        },
      },
    });

    await screen.findByText('יתרה ב־2 בוטים');
    expect(document.body).not.toHaveTextContent('9,999.99');
    expect(document.body).not.toHaveTextContent('רשת ניסיון');
  });
});

describe('ControlPanel - the balance by bot', () => {
  it('draws a ring with the share of each bot, and the legend says it in words and percentages', async () => {
    await renderPanel();

    const ring = await screen.findByRole('img', { name: /היתרה לפי בוט/ });
    expect(ring).toHaveAccessibleName('היתרה לפי בוט: ETH סווינג 68.1%, BTC מגמה 31.9%');
    const section = screen.getByRole('region', { name: 'היתרה לפי בוט' });
    const [first, second] = within(section).getAllByRole('listitem');
    expect(first).toHaveTextContent('ETH סווינג');
    expect(first).toHaveTextContent('512.40 USDT');
    expect(first).toHaveTextContent('68.1%');
    expect(second).toHaveTextContent('BTC מגמה');
    expect(second).toHaveTextContent('31.9%');
    // The ring itself carries no figure of money.
    expect(ring.textContent).not.toMatch(/\d/);
  });

  // The owner, 2026-12-11: "data from one bot too".
  it('draws a whole ring for one bot, 100%, with the bot and its balance beside it and a line that says why it is whole', async () => {
    await renderPanel({
      bots: [ETH],
      numbers: {
        totals: TWO_BOTS.totals,
        bots: [TWO_BOTS.bots[0]!],
      },
    });

    const section = await screen.findByRole('region', { name: 'היתרה לפי בוט' });
    const ring = within(section).getByRole('img');
    expect(ring).toHaveAccessibleName('היתרה לפי בוט: ETH סווינג 100.0%');
    // The track and one piece, with no gap in it: a notch at the top would say "two pieces".
    const circles = [...ring.querySelectorAll('circle')];
    expect(circles).toHaveLength(2);
    expect(circles[1]?.getAttribute('stroke-dasharray')).toMatch(/ 0$/);
    const [only] = within(section).getAllByRole('listitem');
    expect(only).toHaveTextContent('ETH סווינג');
    expect(only).toHaveTextContent('512.40 USDT');
    expect(only).toHaveTextContent('100.0%');
    expect(section).toHaveTextContent('כל היתרה כרגע בבוט אחד');
  });

  it('draws no ring, and says when it will appear, when the only bot has no balance read yet', async () => {
    await renderPanel({
      bots: [ETH],
      numbers: {
        totals: TWO_BOTS.totals,
        bots: [
          { connectionId: 'c1', numbers: sampleBotNumbers({ network: 'mainnet', balance: null }) },
        ],
      },
    });

    const section = await screen.findByRole('region', { name: 'היתרה לפי בוט' });
    expect(within(section).queryByRole('img')).not.toBeInTheDocument();
    expect(section).toHaveTextContent('אחרי שהיתרה נקראת מהבורסה');
  });
});

describe('ControlPanel - the state of the bots', () => {
  it('is one card of four tiles, in their own words, and the one that needs attention is quiet at zero', async () => {
    await renderPanel();

    const status = await screen.findByRole('region', { name: 'מצב הבוטים' });
    const tiles = within(status)
      .getAllByRole('listitem')
      .map((item) => [...item.querySelectorAll('p')].map((p) => p.textContent));
    expect(tiles).toEqual([
      ['בוטים', '2'],
      ['פעילים', '2'],
      ['לא פעילים', '0'],
      ['דורשים טיפול', '0'],
    ]);
    expect(within(status).getAllByRole('listitem')[3]).not.toHaveClass('border-down');
  });
});

describe('ControlPanel - the table of the bots', () => {
  it('has a row for each bot with its name, state, balance, what it holds, its result and its trades', async () => {
    await renderPanel();

    const eth = rowOf('ETH סווינג');
    expect(eth).toHaveTextContent('ETHUSDT');
    expect(within(eth).getByText('512.40 USDT')).toBeVisible();
    expect(within(eth).getByText('412.80 USDT')).toBeVisible();
    expect(within(eth).getByText('+18.62 USDT')).toBeVisible();
    expect(eth).toHaveTextContent('7 קניות · 7 מכירות');
    const btc = rowOf('BTC מגמה');
    expect(within(btc).getByText('−6.15 USDT')).toBeVisible();
    expect(within(btc).getByText('הפסד')).toBeVisible();
  });

  it('sits in a box that can be reached from the keyboard, because it scrolls sideways when the screen is narrow', async () => {
    await renderPanel();

    const box = screen.getByRole('region', { name: /הבוטים שלי בכסף אמיתי/ });
    expect(box).toHaveAttribute('tabindex', '0');
    expect(within(box).getByRole('table')).toBeInTheDocument();
  });

  it('is a real table: a caption, column headers, the bot as the header of its row, and a link that names the bot', async () => {
    await renderPanel();

    const t = table();
    expect(t).toHaveAccessibleName(/הבוטים שלי בכסף אמיתי/);
    expect(
      within(t)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual([
      'בוט',
      'מצב',
      'יתרה פנויה',
      'פוזיציה פתוחה, עלות',
      'תוצאה סגורה',
      'עסקאות',
      'פרטים',
    ]);
    expect(within(rowOf('ETH סווינג')).getByRole('rowheader')).toHaveTextContent('ETH סווינג');
    expect(
      within(rowOf('ETH סווינג')).getByRole('link', { name: 'פרטים על הבוט ETH סווינג' }),
    ).toHaveAttribute('href', '/bots/c1');
  });

  it('shows "אין" for a bot that holds nothing and "אין עדיין" for a result that has not closed, never a zero', async () => {
    await renderPanel({
      numbers: {
        ...TWO_BOTS,
        bots: [
          {
            connectionId: 'c1',
            numbers: sampleBotNumbers({ network: 'mainnet', balance: balance('50') }),
          },
          TWO_BOTS.bots[1]!,
        ],
      },
    });

    const row = rowOf('ETH סווינג');
    expect(within(row).getAllByText('אין עדיין').length).toBeGreaterThanOrEqual(2);
    expect(within(row).getByText('—')).toBeVisible();
    expect(row.textContent).not.toMatch(/(^|\s)0(\.00)?(\s|$)/);
  });

  it('says when the last try to read a balance failed, so a figure that may be old is not shown as new', async () => {
    await renderPanel({
      numbers: {
        ...TWO_BOTS,
        bots: [
          {
            connectionId: 'c1',
            numbers: sampleBotNumbers({
              network: 'mainnet',
              balance: { ...balance('50'), lastReadFailed: true },
            }),
          },
          TWO_BOTS.bots[1]!,
        ],
      },
    });

    expect(within(rowOf('ETH סווינג')).getByText('ייתכן שהסכום ישן')).toBeVisible();
  });
});

describe('ControlPanel - when the numbers cannot be read', () => {
  it('shows the card of the error with words chosen by its code, no orange button, and the focus goes to the heading on a retry', async () => {
    const { botNumbersClient } = await renderPanel({ error: new NetworkError() });

    const money = await screen.findByRole('heading', MONEY_HEADING);
    const alert = await screen.findByRole('alert');
    expect(alert).toBeVisible();
    botNumbersClient.forPerson.mockResolvedValue(samplePersonNumbers(TWO_BOTS));
    const retry = screen.getByRole('button', { name: /נסו שוב/ });
    expect(retry.className).not.toMatch(/bg-cta/);
    await userEvent.click(retry);

    await waitFor(() => expect(botNumbersClient.forPerson).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('יתרה ב־2 בוטים')).toBeVisible();
    expect(money).toHaveFocus();
  });

  it('keeps the bots on the page, and the state card, and says "לא נטען" in the rows', async () => {
    await renderPanel({ error: new NetworkError() });

    await screen.findByRole('alert');
    expect(within(rowOf('ETH סווינג')).getAllByText('לא נטען')).toHaveLength(4);
    expect(screen.getByRole('region', { name: 'מצב הבוטים' })).toBeVisible();
    expect(screen.queryByRole('img', { name: /היתרה לפי בוט/ })).not.toBeInTheDocument();
  });

  it('never shows the text of the server’s error', async () => {
    await renderPanel({ error: new ApiError(500, 'INTERNAL', 'stack trace and a secret') });

    await screen.findByRole('alert');
    expect(document.body).not.toHaveTextContent('stack trace and a secret');
  });
});

describe('ControlPanel - the amounts hidden by the eye of the bar', () => {
  it('shows no figure of money anywhere on the page when the person hid them, and keeps the percentages and the counts', async () => {
    await renderPanel({ hideAmounts: true });

    await screen.findByText('יתרה ב־2 בוטים');
    const main = screen.getByRole('main');
    for (const figure of [
      '752.40',
      '512.40',
      '240.00',
      '552.90',
      '412.80',
      '140.10',
      '14.87',
      '18.62',
      '6.15',
      '0.12',
      '0.0015',
    ]) {
      expect(main).not.toHaveTextContent(figure);
    }
    expect(main).toHaveTextContent('68.1%');
    expect(main).toHaveTextContent('31.9%');
    expect(
      within(screen.getByRole('region', { name: 'מצב הבוטים' }))
        .getByText('בוטים')
        .closest('li'),
    ).toHaveTextContent('2');
    expect(within(rowOf('ETH סווינג')).getAllByText('סכום מוסתר').length).toBeGreaterThanOrEqual(3);
  });

  it('hides the figures at once when the eye is pressed, and shows them again on the next press', async () => {
    const { client } = await renderPanel();
    client.setPreferences.mockImplementation((hide) =>
      Promise.resolve(sampleUser({ emailVerified: true, hideAmounts: hide })),
    );
    await screen.findByText('יתרה ב־2 בוטים');
    expect(within(cardOf('יתרה ב־2 בוטים')).getByText('752.40 USDT')).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: 'הסתרת הסכומים' }));
    expect(screen.getByRole('main')).not.toHaveTextContent('752.40');

    await userEvent.click(screen.getByRole('button', { name: 'הסתרת הסכומים' }));
    expect(await within(cardOf('יתרה ב־2 בוטים')).findByText('752.40 USDT')).toBeVisible();
  });
});
