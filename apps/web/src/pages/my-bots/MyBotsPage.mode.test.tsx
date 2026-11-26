import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { Connection } from '../../api/botsClient.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { createFakeBotsClient, sampleConnection } from '../../test/fakeBotsClient.js';
import { createFakeHeldOrdersClient, sampleHeldOrder } from '../../test/fakeHeldOrdersClient.js';
import { createFakeProposalsClient, sampleProposal } from '../../test/fakeProposalsClient.js';
import { waitForLoaded } from '../../test/loading.js';
import { renderApp } from '../../test/render.js';
import { MyBotsPage } from './MyBotsPage.js';

// What manual mode adds to the bots page (docs/design/data-pages.md): the name of a bot leads to its own page, its card says how it trades,
// and a bot with a proposal waiting carries the flag "הצעה לאישור" beside its state - one with an order that waits carries "פקודה מחכה לכם".

const renderPage = (
  bots: readonly Connection[],
  waitingFor: readonly string[] = [],
  heldFor: readonly string[] = [],
) => {
  const botsClient = createFakeBotsClient();
  botsClient.listConnections.mockResolvedValue([...bots]);
  const proposalsClient = createFakeProposalsClient();
  proposalsClient.listWaiting.mockResolvedValue(
    waitingFor.map((connectionId) => sampleProposal({ id: `p-${connectionId}`, connectionId })),
  );
  const heldOrdersClient = createFakeHeldOrdersClient();
  heldOrdersClient.list.mockResolvedValue(
    heldFor.map((connectionId) => sampleHeldOrder({ id: `o-${connectionId}`, connectionId })),
  );
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
  renderApp(
    <Routes>
      <Route path="/bots" element={<MyBotsPage />} />
      <Route path="/bots/:id" element={<p>bot page</p>} />
    </Routes>,
    { route: '/bots', botsClient, proposalsClient, heldOrdersClient, client },
  );
};

const cardOf = (name: string) => screen.getByRole('region', { name });

describe('MyBotsPage - manual mode', () => {
  it('leads from the name of a bot to the page of that bot', async () => {
    renderPage([sampleConnection({ id: 'conn-7', mode: 'manual' })]);
    await waitForLoaded();

    const link = within(cardOf('BTC 1D · אסטרטגיה 1')).getByRole('link', {
      name: 'BTC 1D · אסטרטגיה 1',
    });
    expect(link).toHaveAttribute('href', '/bots/conn-7');
  });

  it.each([
    ['manual', 'מסחר ידני'],
    ['auto', 'מסחר אוטומטי'],
  ] as const)('says that a %s bot trades that way, in its card', async (mode, words) => {
    renderPage([sampleConnection({ mode })]);
    await waitForLoaded();

    expect(cardOf('BTC 1D · אסטרטגיה 1')).toHaveTextContent(`Binance · חשבון בוט BTC · ${words}`);
  });

  it('says honestly that a bot made before the choice existed has none', async () => {
    renderPage([sampleConnection()]);
    await waitForLoaded();

    expect(cardOf('BTC 1D · אסטרטגיה 1')).toHaveTextContent('מצב המסחר לא נבחר');
  });

  it('flags the card of a bot with a proposal waiting, in words, and no other card', async () => {
    const waiting = sampleConnection({ id: 'c1', mode: 'manual' });
    const quiet = sampleConnection({
      id: 'c2',
      mode: 'manual',
      botId: 'bot-2',
      bot: { ...sampleConnection().bot!, id: 'bot-2', name: 'ETH 4h' },
    });
    renderPage([waiting, quiet], ['c1']);
    await waitForLoaded();

    expect(await within(cardOf('BTC 1D · אסטרטגיה 1')).findByText('הצעה לאישור')).toBeVisible();
    expect(within(cardOf('ETH 4h')).queryByText('הצעה לאישור')).not.toBeInTheDocument();
  });

  it('flags the card of a bot whose order waits, in its own words, and no other card', async () => {
    const waiting = sampleConnection({ id: 'c1', mode: 'auto' });
    const quiet = sampleConnection({
      id: 'c2',
      mode: 'auto',
      botId: 'bot-2',
      bot: { ...sampleConnection().bot!, id: 'bot-2', name: 'ETH 4h' },
    });
    renderPage([waiting, quiet], [], ['c1']);
    await waitForLoaded();

    const card = cardOf('BTC 1D · אסטרטגיה 1');
    expect(await within(card).findByText('פקודה מחכה לכם')).toBeVisible();
    expect(within(card).queryByText('הצעה לאישור')).not.toBeInTheDocument();
    expect(within(cardOf('ETH 4h')).queryByText('פקודה מחכה לכם')).not.toBeInTheDocument();
  });
});
