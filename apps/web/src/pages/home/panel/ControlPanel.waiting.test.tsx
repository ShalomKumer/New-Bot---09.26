import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Connection } from '../../../api/botsClient.js';
import type { ExchangeOutageView } from '../../../api/exchangeStatusClient.js';
import type { HeldOrderView } from '../../../api/heldOrdersClient.js';
import { ApiError } from '../../../api/http.js';
import { botOf, realMoney } from '../../../test/everyBot.js';
import { createFakeAuthClient, sampleUser } from '../../../test/fakeAuthClient.js';
import { createFakeBotsClient } from '../../../test/fakeBotsClient.js';
import {
  createFakeExchangeStatusClient,
  sampleOutage,
} from '../../../test/fakeExchangeStatusClient.js';
import { createFakeHeldOrdersClient, sampleHeldOrder } from '../../../test/fakeHeldOrdersClient.js';
import { createFakeProposalsClient, sampleProposal } from '../../../test/fakeProposalsClient.js';
import { renderApp } from '../../../test/render.js';
import { ControlPanel } from './ControlPanel.js';

// What waits after an exchange did not work, on the signed-in home (docs/engine.md, ADR-7): a note for the orders that wait for their owner,
// the flag on the bot's row, and a note about an exchange that is not working. Words, never colour.

const bot = (id: string, name: string): Connection => {
  const base = botOf('active', 'active', true);
  return { ...base, id, mode: 'auto', bot: base.bot === null ? null : { ...base.bot, name } };
};

const renderPanel = ({
  held = [],
  proposals = [],
  outages = [],
  outageError,
}: {
  held?: HeldOrderView[];
  proposals?: string[];
  outages?: ExchangeOutageView[];
  outageError?: unknown;
} = {}) => {
  const botsClient = createFakeBotsClient();
  botsClient.listConnections.mockResolvedValue(
    realMoney([bot('c1', 'בוט ראשון'), bot('c2', 'בוט שני')]),
  );
  const heldOrdersClient = createFakeHeldOrdersClient();
  heldOrdersClient.list.mockResolvedValue(held);
  const proposalsClient = createFakeProposalsClient();
  proposalsClient.listWaiting.mockResolvedValue(
    proposals.map((connectionId) => sampleProposal({ id: `p-${connectionId}`, connectionId })),
  );
  const exchangeStatusClient = createFakeExchangeStatusClient();
  if (outageError === undefined) exchangeStatusClient.outages.mockResolvedValue(outages);
  else exchangeStatusClient.outages.mockRejectedValue(outageError);
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
  renderApp(<ControlPanel displayName="נועה" documentsPending={false} />, {
    botsClient,
    heldOrdersClient,
    proposalsClient,
    exchangeStatusClient,
    client,
  });
  return { exchangeStatusClient };
};

const rowOf = async (name: string) =>
  (await screen.findByRole('heading', { level: 3, name })).closest('li') as HTMLElement;
const main = () => within(screen.getByRole('main'));
const noteWith = async (words: RegExp) => {
  const text = await main().findByText(words);
  return text.closest('p')?.parentElement as HTMLElement;
};

describe('ControlPanel - what waits after a trouble with an exchange', () => {
  it('flags the row of a bot whose order waits, in its own words, and no other row', async () => {
    renderPanel({ held: [sampleHeldOrder({ connectionId: 'c2' })] });

    const waiting = await rowOf('בוט שני');
    expect(await within(waiting).findByText('פקודה מחכה לכם')).toBeVisible();
    expect(within(waiting).queryByText('הצעה לאישור')).not.toBeInTheDocument();
    expect(within(await rowOf('בוט ראשון')).queryByText('פקודה מחכה לכם')).not.toBeInTheDocument();
  });

  it('puts a note for one held order with a link straight to its bot, and promises no expiry', async () => {
    renderPanel({ held: [sampleHeldOrder({ connectionId: 'c1' })] });

    const note = await noteWith(/פקודה אחת מחכה להחלטה שלכם/);
    expect(note).toHaveTextContent('בלי החלטה לא יישלח דבר.');
    expect(note).not.toHaveTextContent('תפוג');
    expect(within(note).getByRole('link', { name: 'הבוטים שלי' })).toHaveAttribute(
      'href',
      '/bots/c1',
    );
  });

  it('counts several held orders, and leads to the bots page when they are of different bots', async () => {
    renderPanel({
      held: [
        sampleHeldOrder({ id: 'o1', connectionId: 'c1' }),
        sampleHeldOrder({ id: 'o2', connectionId: 'c2' }),
      ],
    });

    const note = await noteWith(/2 פקודות מחכות להחלטה שלכם/);
    expect(within(note).getByRole('link', { name: 'הבוטים שלי' })).toHaveAttribute('href', '/bots');
  });

  it('keeps the note of proposals apart from the note of held orders, and says a proposal has no time limit', async () => {
    renderPanel({ held: [sampleHeldOrder({ connectionId: 'c1' })], proposals: ['c2'] });

    const proposals = await main().findByText(/הצעה אחת ממתינה לאישורכם/);
    expect(proposals).toHaveTextContent('ממתינה לכם בלי מגבלת זמן');
    expect(proposals).not.toHaveTextContent('פגה');
    expect(await main().findByText(/פקודה אחת מחכה להחלטה שלכם/)).toBeVisible();
  });

  it('says an exchange is not working: since when, how many orders wait, and leads to the one bot it touches', async () => {
    renderPanel({
      outages: [
        sampleOutage({
          connectionIds: ['c1'],
          orders: [
            {
              connectionId: 'c1',
              side: 'buy',
              symbol: 'BTCUSDT',
              signalReceivedAt: '2026-11-26T09:00:00.000Z',
              delivery: 'unknown',
            },
          ],
        }),
      ],
    });

    const note = await noteWith(/יש תקלה בקשר עם/);
    expect(note).toHaveTextContent('יש תקלה בקשר עם Binance מאז');
    expect(note).toHaveTextContent('פקודה אחת שלכם מחכה שהקשר יחזור.');
    expect(note).toHaveTextContent('אנחנו ממשיכים לבדוק את הקשר באופן אוטומטי.');
    expect(note).not.toHaveTextContent('לא נשלח');
    expect(within(note).getByRole('link', { name: 'הבוטים שלי' })).toHaveAttribute(
      'href',
      '/bots/c1',
    );
  });

  it('says the connection is coming back, and leads to the bots page when it touches several', async () => {
    renderPanel({ outages: [sampleOutage({ state: 'recovering', connectionIds: ['c1', 'c2'] })] });

    const note = await noteWith(/הקשר עם/);
    expect(note).toHaveTextContent('הקשר עם Binance חוזר');
    expect(within(note).getByRole('link', { name: 'הבוטים שלי' })).toHaveAttribute('href', '/bots');
  });

  it('puts the notes inside the one polite region of the home', async () => {
    renderPanel({ outages: [sampleOutage({ connectionIds: ['c1'] })] });

    const text = await main().findByText(/יש תקלה בקשר עם/);
    expect(text.closest('[role="status"]')).not.toBeNull();
  });

  it('shows the home as usual, with no note, when the status cannot be read', async () => {
    const { exchangeStatusClient } = renderPanel({
      outageError: new ApiError(500, 'INTERNAL_ERROR', 'x'),
    });

    await rowOf('בוט ראשון');
    await waitFor(() => expect(exchangeStatusClient.outages).toHaveBeenCalled());
    expect(main().queryByText(/תקלה בקשר/)).not.toBeInTheDocument();
    expect(main().queryByRole('alert')).not.toBeInTheDocument();
  });
});
