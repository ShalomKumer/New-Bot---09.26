import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Connection } from '../../../api/botsClient.js';
import { botOf, realMoney } from '../../../test/everyBot.js';
import { createFakeAuthClient, sampleUser } from '../../../test/fakeAuthClient.js';
import { createFakeBotsClient } from '../../../test/fakeBotsClient.js';
import { createFakeProposalsClient, sampleProposal } from '../../../test/fakeProposalsClient.js';
import { renderApp } from '../../../test/render.js';
import { ControlPanel } from './ControlPanel.js';

// What the manual mode adds to the signed-in home (docs/design/data-pages.md, "The home: the money row and the sign"): a manual bot says so
// in its row, a bot with a proposal waiting carries the flag "הצעה לאישור", and a note says what waits and where to go. Words, never colour.

const bot = (id: string, name: string, mode?: 'auto' | 'manual'): Connection => {
  const base = botOf('active', 'active', true);
  return {
    ...base,
    id,
    ...(mode === undefined ? {} : { mode }),
    bot: base.bot === null ? null : { ...base.bot, name, symbol: 'ETHUSDT', timeframe: '4h' },
  };
};

const renderPanel = (bots: readonly Connection[], waitingFor: readonly string[]) => {
  const botsClient = createFakeBotsClient();
  botsClient.listConnections.mockResolvedValue(realMoney(bots));
  const proposalsClient = createFakeProposalsClient();
  proposalsClient.listWaiting.mockResolvedValue(
    waitingFor.map((connectionId) => sampleProposal({ id: `p-${connectionId}`, connectionId })),
  );
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
  renderApp(<ControlPanel displayName="נועה" documentsPending={false} />, {
    botsClient,
    proposalsClient,
    client,
  });
};

const rowOf = async (name: string) =>
  (await screen.findByRole('heading', { level: 3, name })).closest('li') as HTMLElement;
const main = () => within(screen.getByRole('main'));

describe('ControlPanel - manual mode', () => {
  it('says a bot is manual in its row, and says nothing of one that is automatic', async () => {
    renderPanel([bot('c1', 'ETH ידני', 'manual'), bot('c2', 'BTC אוטומטי', 'auto')], []);

    expect(await rowOf('ETH ידני')).toHaveTextContent('Binance · חשבון בוט BTC · מסחר ידני');
    expect(await rowOf('BTC אוטומטי')).not.toHaveTextContent('מסחר ידני');
    expect(await rowOf('BTC אוטומטי')).not.toHaveTextContent('מסחר אוטומטי');
  });

  it('flags the row of a bot with a proposal waiting, in words, and no other row', async () => {
    renderPanel([bot('c1', 'ETH ידני', 'manual'), bot('c2', 'BTC ידני', 'manual')], ['c1']);

    const waiting = await rowOf('ETH ידני');
    expect(await within(waiting).findByText('הצעה לאישור')).toBeVisible();
    expect(within(await rowOf('BTC ידני')).queryByText('הצעה לאישור')).not.toBeInTheDocument();
  });

  it('puts a note for one proposal that waits, with a link straight to that bot’s page', async () => {
    renderPanel([bot('c1', 'ETH ידני', 'manual'), bot('c2', 'BTC ידני', 'manual')], ['c2']);

    const note = await main().findByText(
      /הצעה אחת ממתינה לאישורכם. לא נשלחת לבורסה פקודה בלי אישור/,
    );
    const link = within(note.parentElement as HTMLElement).getByRole('link', {
      name: 'הבוטים שלי',
    });
    expect(link).toHaveAttribute('href', '/bots/c2');
  });

  it('puts one note for several, with a link to the bots page, where each row is flagged', async () => {
    renderPanel([bot('c1', 'ETH ידני', 'manual'), bot('c2', 'BTC ידני', 'manual')], ['c1', 'c2']);

    const note = await main().findByText(/2 הצעות ממתינות לאישורכם/);
    expect(
      within(note.parentElement as HTMLElement).getByRole('link', { name: 'הבוטים שלי' }),
    ).toHaveAttribute('href', '/bots');
  });

  it('has no note when nothing waits', async () => {
    renderPanel([bot('c1', 'ETH ידני', 'manual')], []);

    await rowOf('ETH ידני');
    expect(main().queryByText(/ממתינות? לאישורכם/)).not.toBeInTheDocument();
  });

  it('says it inside the one polite region of the notes, so it is read once and not announced twice', async () => {
    renderPanel([bot('c1', 'ETH ידני', 'manual')], ['c1']);

    const note = await main().findByText(/הצעה אחת ממתינה לאישורכם/);
    expect(note.closest('[role="status"]')).not.toBeNull();
    // The note is not a region of its own.
    expect(note.closest('[role="alert"]')).toBeNull();
  });
});
