import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from './App.js';
import type { SessionSync } from './lib/sessionSync.js';
import { createFakeAdminAuditClient } from './test/fakeAdminAuditClient.js';
import { createFakeAdminConsentsClient } from './test/fakeAdminConsentsClient.js';
import { createFakeAdminMessagesClient } from './test/fakeAdminMessagesClient.js';
import { createFakeAdminUsersClient } from './test/fakeAdminUsersClient.js';
import { createFakeAuthClient, sampleUser } from './test/fakeAuthClient.js';
import { createFakeBotsClient, sampleConnection } from './test/fakeBotsClient.js';
import { createFakeContactClient } from './test/fakeContactClient.js';
import { createSessionBus } from './test/sessionBus.js';

// Iron rule S9, end to end: two people use one device, one after the other, and the second never meets
// anything of the first - not on the page, not in a field, not in the words a screen reader is told.

const dana = sampleUser({
  id: 'user-dana',
  email: 'dana@example.com',
  displayName: 'דנה',
  emailVerified: true,
});
const moshe = sampleUser({
  id: 'user-moshe',
  email: 'moshe@example.com',
  displayName: 'משה',
  emailVerified: true,
});

const DANA_PRIVATE = 'הבוט הפרטי של דנה';
const MOSHE_PRIVATE = 'הבוט הפרטי של משה';

const botOf = (userId: string, name: string) =>
  sampleConnection({
    id: `conn-${userId}`,
    userId,
    bot: {
      id: `bot-${userId}`,
      name,
      symbol: 'BTCUSDT',
      timeframe: '1D',
      status: 'active',
      supportedExchanges: ['binance'],
    },
  });

const setUp = (route: string, sync?: SessionSync) => {
  const client = createFakeAuthClient();
  const botsClient = createFakeBotsClient();
  const view = () =>
    render(
      <MemoryRouter initialEntries={[route]}>
        <App
          client={client}
          botsClient={botsClient}
          adminUsersClient={createFakeAdminUsersClient()}
          adminAuditClient={createFakeAdminAuditClient()}
          adminConsentsClient={createFakeAdminConsentsClient()}
          adminMessagesClient={createFakeAdminMessagesClient()}
          contactClient={createFakeContactClient()}
          sessionSync={sync}
        />
      </MemoryRouter>,
    );
  return { client, botsClient, view };
};

/** Everything a person could read or copy from the page: its text and what sits in its fields. */
const everythingShown = (): string => {
  const fields = [...document.querySelectorAll('input, textarea, select')]
    .map((field) => (field as HTMLInputElement).value)
    .join(' ');
  return `${document.body.textContent ?? ''} ${fields}`;
};

const nothingOfDana = () => {
  const shown = everythingShown();
  expect(shown).not.toContain('דנה');
  expect(shown).not.toContain('dana@example.com');
  expect(shown).not.toContain(DANA_PRIVATE);
};

describe('two people, one device', () => {
  it('one signs out and the other signs in: the second meets nothing of the first', async () => {
    const { client, botsClient, view } = setUp('/bots');
    client.me.mockResolvedValue(dana);
    botsClient.listConnections.mockResolvedValue([botOf(dana.id, DANA_PRIVATE)]);
    view();
    expect(await screen.findByText(DANA_PRIVATE)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'התנתקות' }));

    // On the sign-in page, ready for the next person - and with no way back to the last one's page.
    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'התנתקות' })).not.toBeInTheDocument();
    nothingOfDana();

    // The second person signs in through the same tab.
    client.login.mockResolvedValue(moshe);
    client.me.mockResolvedValue(moshe);
    botsClient.listConnections.mockResolvedValue([botOf(moshe.id, MOSHE_PRIVATE)]);
    await userEvent.click(await screen.findByRole('button', { name: 'המשך עם אימייל' }));
    await userEvent.type(screen.getByLabelText('אימייל'), 'moshe@example.com');
    await userEvent.type(screen.getByLabelText('סיסמה'), 'a long enough passphrase');
    await userEvent.click(screen.getByRole('button', { name: 'התחברות' }));
    expect(await screen.findByRole('button', { name: 'התנתקות' })).toBeVisible();
    // Not taken to where Dana was: she left no way back. (A path is not an account, but it can hold an id.)
    expect(screen.queryByText(DANA_PRIVATE)).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('link', { name: 'בוטים' }));

    expect(await screen.findByText(MOSHE_PRIVATE)).toBeInTheDocument();
    nothingOfDana();
  });

  it('a sign-out in another tab empties this one at once: a half-written message does not wait', async () => {
    const bus = createSessionBus();
    const { client, view } = setUp('/contact', bus.tab());
    client.me.mockResolvedValue(dana);
    view();
    await userEvent.type(await screen.findByLabelText('ההודעה'), 'פרטים שדנה כתבה');
    expect(everythingShown()).toContain('פרטים שדנה כתבה');

    act(() => bus.tab().announce('signed-out'));

    await waitFor(() => expect(screen.getByLabelText('האימייל שלכם')).toBeVisible());
    expect(everythingShown()).not.toContain('פרטים שדנה כתבה');
    nothingOfDana();
  });

  it('a sign-in of someone else in another tab replaces the person this one shows', async () => {
    const bus = createSessionBus();
    const { client, botsClient, view } = setUp('/bots', bus.tab());
    client.me.mockResolvedValue(dana);
    botsClient.listConnections.mockResolvedValue([botOf(dana.id, DANA_PRIVATE)]);
    view();
    expect(await screen.findByText(DANA_PRIVATE)).toBeInTheDocument();
    // Meanwhile, in another tab: Dana left, Moshe signed in. The cookies are the browser's.
    client.me.mockResolvedValue(moshe);
    botsClient.listConnections.mockResolvedValue([botOf(moshe.id, MOSHE_PRIVATE)]);

    act(() => bus.tab().announce('signed-in'));

    expect(await screen.findByText(MOSHE_PRIVATE)).toBeInTheDocument();
    nothingOfDana();
  });

  it('the words a screen reader was told for the first person are gone for the second', async () => {
    const bus = createSessionBus();
    const { client, view } = setUp('/contact', bus.tab());
    client.me.mockResolvedValue(dana);
    view();
    const region = () => document.querySelector('.sr-only[aria-live]');
    // Dana sends a message: the page tells a screen reader so (and the words are hers to hear).
    const topics = (await screen.findByLabelText('נושא')) as HTMLSelectElement;
    await userEvent.selectOptions(topics, topics.options[1]?.value ?? '');
    await userEvent.type(screen.getByLabelText('ההודעה'), 'שלום, יש לי שאלה על החשבון שלי בבקשה');
    await userEvent.click(screen.getByRole('button', { name: 'שליחה' }));
    await waitFor(() => expect(region()).toHaveTextContent('הפנייה נשלחה'));

    act(() => bus.tab().announce('signed-out'));

    await waitFor(() => expect(screen.getByLabelText('האימייל שלכם')).toBeVisible());
    expect(region()?.textContent).toBe('');
  });
});
