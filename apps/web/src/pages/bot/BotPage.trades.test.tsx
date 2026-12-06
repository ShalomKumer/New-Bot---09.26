import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, Route, Routes } from 'react-router';
import type { BotTradesPage } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { NetworkError } from '../../api/http.js';
import {
  TRADES_EMPTY,
  TRADES_HEADING,
  TRADES_LIST_LABEL,
  TRADE_STATUS_FLAG,
} from '../../lib/bot-trades/tradeWords.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { createFakeBotNumbersClient, sampleBotNumbers } from '../../test/fakeBotNumbersClient.js';
import {
  createFakeBotTradesClient,
  sampleTradeRow,
  sampleTradesPage,
} from '../../test/fakeBotTradesClient.js';
import { createFakeBotsClient, sampleConnection } from '../../test/fakeBotsClient.js';
import { createFakeHeldOrdersClient, sampleHeldOrder } from '../../test/fakeHeldOrdersClient.js';
import { createFakeProposalsClient, sampleProposal } from '../../test/fakeProposalsClient.js';
import { waitForLoaded } from '../../test/loading.js';
import { renderApp } from '../../test/render.js';
import { BotPage } from './BotPage.js';

// The list of the bot's orders on its page: where it stands, that it asks for its own data, and that a decision on an order that waited reads it again.

const ID = 'conn-1';

const renderBot = async ({
  waiting = [],
  held = [],
  tradesError,
  first = sampleTradesPage(),
}: {
  waiting?: ReturnType<typeof sampleProposal>[];
  held?: ReturnType<typeof sampleHeldOrder>[];
  /** The list cannot be read. */
  tradesError?: unknown;
  first?: BotTradesPage;
} = {}) => {
  const botsClient = createFakeBotsClient();
  botsClient.getConnection.mockResolvedValue(sampleConnection({ id: ID, mode: 'manual' }));
  const proposalsClient = createFakeProposalsClient();
  proposalsClient.listWaiting.mockResolvedValue(waiting);
  const heldOrdersClient = createFakeHeldOrdersClient();
  heldOrdersClient.list.mockResolvedValue(held);
  const botNumbersClient = createFakeBotNumbersClient();
  botNumbersClient.forBot.mockResolvedValue(sampleBotNumbers());
  const botTradesClient = createFakeBotTradesClient();
  if (tradesError === undefined) botTradesClient.forBot.mockResolvedValue(first);
  else botTradesClient.forBot.mockRejectedValue(tradesError);
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
  renderApp(
    <Routes>
      <Route path="/bots/:id" element={<BotPage />} />
      <Route path="*" element={<p>not found page</p>} />
    </Routes>,
    {
      route: `/bots/${ID}`,
      client,
      botsClient,
      proposalsClient,
      heldOrdersClient,
      botNumbersClient,
      botTradesClient,
    },
  );
  await waitForLoaded();
  return { botTradesClient, heldOrdersClient };
};

const filledOnes = () =>
  [...document.querySelectorAll<HTMLElement>('main button, main a')].filter((element) =>
    /\bbg-(cta|danger)\b/.test(element.className),
  );

describe('BotPage - the orders of the bot', () => {
  it('asks for the orders of THIS bot, and shows them under the numbers, which come under the decision that waits', async () => {
    const { botTradesClient } = await renderBot({
      waiting: [sampleProposal()],
      first: sampleTradesPage({ trades: [sampleTradeRow()] }),
    });

    await screen.findByRole('list', { name: TRADES_LIST_LABEL });
    expect(botTradesClient.forBot).toHaveBeenCalledWith(ID, undefined);
    const approve = screen.getByRole('button', { name: 'אישור הפקודה' });
    const numbers = screen.getByRole('heading', { level: 2, name: 'המספרים של הבוט' });
    const trades = screen.getByRole('heading', { level: 2, name: TRADES_HEADING });
    const follows = (first: HTMLElement, second: HTMLElement) =>
      first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(follows(approve, numbers)).toBeTruthy();
    expect(follows(numbers, trades)).toBeTruthy();
  });

  it('says the bot has made no order when it has made none', async () => {
    await renderBot();

    expect(await screen.findByText(TRADES_EMPTY)).toBeVisible();
  });

  it('a decision that waits is on the page whether or not the list can be read - and the page still has one filled button', async () => {
    await renderBot({ waiting: [sampleProposal()], tradesError: new NetworkError() });

    expect(screen.getByRole('button', { name: 'אישור הפקודה' })).toBeVisible();
    const section = screen
      .getByRole('heading', { level: 2, name: TRADES_HEADING })
      .closest('section') as HTMLElement;
    await waitFor(() => expect(within(section).getByRole('alert')).toBeVisible());
    expect(filledOnes()).toHaveLength(1);
    // The numbers beside it are its own section: they read on.
    expect(screen.getByRole('heading', { level: 2, name: 'המספרים של הבוט' })).toBeVisible();
  });

  it('reads the list again when the owner gives up an order that was held, so its row is not shown as it was while it waited', async () => {
    const user = userEvent.setup();
    const { botTradesClient, heldOrdersClient } = await renderBot({
      held: [sampleHeldOrder({ connectionId: ID })],
      first: sampleTradesPage({ trades: [sampleTradeRow({ status: 'held', symbol: 'BTCUSDT' })] }),
    });
    await screen.findByRole('list', { name: TRADES_LIST_LABEL });
    expect(screen.getByText(TRADE_STATUS_FLAG.held)).toBeVisible();
    expect(botTradesClient.forBot).toHaveBeenCalledTimes(1);

    heldOrdersClient.dismiss.mockResolvedValue();
    heldOrdersClient.list.mockResolvedValue([]);
    botTradesClient.forBot.mockResolvedValue(
      sampleTradesPage({
        trades: [sampleTradeRow({ status: 'skipped', skipReason: 'dismissed_by_owner' })],
      }),
    );
    await user.click(screen.getByRole('button', { name: 'ויתור על הפקודה' }));

    await waitFor(() => expect(botTradesClient.forBot).toHaveBeenCalledTimes(2));
    const list = await screen.findByRole('list', { name: TRADES_LIST_LABEL });
    expect(await within(list).findByText(TRADE_STATUS_FLAG.skipped)).toBeVisible();
    expect(within(list).queryByText(TRADE_STATUS_FLAG.held)).not.toBeInTheDocument();
  });

  it('does not read the list again for a page that changed nothing about what is held', async () => {
    const { botTradesClient } = await renderBot({
      held: [sampleHeldOrder({ connectionId: ID })],
      first: sampleTradesPage({ trades: [sampleTradeRow()] }),
    });
    await screen.findByRole('list', { name: TRADES_LIST_LABEL });

    expect(botTradesClient.forBot).toHaveBeenCalledTimes(1);
  });

  it('never shows the orders of one bot under another: a new bot starts from loading', async () => {
    const botsClient = createFakeBotsClient();
    botsClient.getConnection.mockImplementation((id: string) =>
      Promise.resolve(sampleConnection({ id, mode: 'manual', status: 'active' })),
    );
    const botTradesClient = createFakeBotTradesClient();
    botTradesClient.forBot.mockImplementation((id: string) =>
      id === 'conn-1'
        ? Promise.resolve(sampleTradesPage({ trades: [sampleTradeRow({ symbol: 'FIRSTUSDT' })] }))
        : new Promise(() => undefined),
    );
    renderApp(
      <>
        <Link to="/bots/conn-2">the next bot</Link>
        <Routes>
          <Route path="/bots/:id" element={<BotPage />} />
        </Routes>
      </>,
      {
        route: '/bots/conn-1',
        botsClient,
        proposalsClient: createFakeProposalsClient(),
        botNumbersClient: createFakeBotNumbersClient(),
        botTradesClient,
      },
    );
    await waitForLoaded();
    await screen.findByText('FIRSTUSDT');

    await userEvent.setup().click(screen.getByRole('link', { name: 'the next bot' }));

    expect(botTradesClient.forBot).toHaveBeenCalledWith('conn-2', undefined);
    expect(screen.queryByText('FIRSTUSDT')).not.toBeInTheDocument();
  });
});
