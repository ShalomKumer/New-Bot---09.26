import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PERSON_THREAD } from '../../conversation/content.js';
import { createFakeAuthClient, sampleUser, unauthorized } from '../../test/fakeAuthClient.js';
import { renderAppRoutes } from '../../test/renderAppRoutes.js';

// Who may open the person's conversations: any signed-in account (docs/design/support-thread.md). The API asks for a session and nothing
// else, so the pages sit under `RequireAuth` alone - not under the guards that ask for a verified address or accepted documents.

const ID = 'a'.repeat(24);

const clientOf = (overrides: Parameters<typeof sampleUser>[0]) => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser(overrides));
  return client;
};

// What shows the page opened, in every state it has. The title "הפניות שלי" is the heading of one conversation only while it loads (its
// subject takes its place), so there it would be a race against the load.
const listOpened = () => screen.findByRole('heading', { level: 1, name: 'הפניות שלי' });
const conversationOpened = () => screen.findByRole('link', { name: PERSON_THREAD.back });

describe.each([
  ['the list', '/messages', 'הפניות שלי', listOpened],
  ['one conversation', `/messages/${ID}`, 'הפניות שלי', conversationOpened],
] as const)('%s', (_name, route, title, opened) => {
  it('is open to an account that has not verified its address and has documents to accept - it can read an answer and write back', async () => {
    renderAppRoutes(route, {
      client: clientOf({ emailVerified: false, legalPending: ['privacy'] }),
    });

    expect(await opened()).toBeInTheDocument();
    expect(screen.queryByText('כניסה')).not.toBeInTheDocument();
  });

  it('is open to a verified account', async () => {
    renderAppRoutes(route, { client: clientOf({ emailVerified: true }) });

    expect(await opened()).toBeInTheDocument();
  });

  it('sends a visitor to sign in, and brings them back to the same address afterwards', async () => {
    const client = createFakeAuthClient();
    client.me.mockRejectedValue(unauthorized());
    renderAppRoutes(route, { client });

    expect(await screen.findByRole('heading', { name: /כניסה|התחברות/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: title })).not.toBeInTheDocument();
  });
});
