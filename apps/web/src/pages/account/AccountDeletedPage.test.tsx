import { act, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { createSessionBus } from '../../test/sessionBus.js';

import type { SessionSync } from '../../lib/sessionSync.js';
import { AccountDeletedPage } from './AccountDeletedPage.js';

const renderPage = (state?: unknown, sessionSync?: SessionSync) => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
  renderApp(
    <Routes>
      <Route path="/account-deleted" element={<AccountDeletedPage />} />
    </Routes>,
    {
      route: state === undefined ? '/account-deleted' : { pathname: '/account-deleted', state },
      client,
      ...(sessionSync !== undefined ? { sessionSync } : {}),
    },
  );
  return client;
};

const signOutButton = () => screen.queryByRole('button', { name: 'התנתקות' });

describe('AccountDeletedPage', () => {
  it('says what happened, and what the site does not do at the exchange', async () => {
    renderPage();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'החשבון נמחק' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/לא סוגר פוזיציות ולא מבטל מפתחות בבורסה/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'לעמוד הראשי' })).toHaveAttribute('href', '/');
  });

  it('ends the session in the browser when it was arrived at from the deletion', async () => {
    renderPage({ deleted: true });
    await screen.findByRole('heading', { level: 1, name: 'החשבון נמחק' });

    await waitFor(() => expect(signOutButton()).not.toBeInTheDocument());
  });

  // The history entry keeps its state; the page spends it, or a reload - or someone else signing in while
  // the page is open - would end that person's session as well (iron rule S9).
  it('ends the session once: whoever signs in afterwards on this page keeps theirs', async () => {
    const bus = createSessionBus();
    const client = renderPage({ deleted: true }, bus.tab());
    await screen.findByRole('heading', { level: 1, name: 'החשבון נמחק' });
    await waitFor(() => expect(signOutButton()).not.toBeInTheDocument());

    // Another person signs in from another tab: this tab asks, and is told who.
    client.me.mockResolvedValue(sampleUser({ id: 'someone-else', emailVerified: true }));
    await act(() => bus.tab().announce('signed-in'));

    expect(await screen.findByRole('button', { name: 'התנתקות' })).toBeInTheDocument();
  });

  it('changes nothing when the address is opened by hand', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'החשבון נמחק' });

    // Still who the server says they are: nothing here forgets a session on its own.
    expect(await screen.findByRole('button', { name: 'התנתקות' })).toBeInTheDocument();
  });
});

/** What a page may carry, as the design has it (docs/design/account.md, round 4): the character, and the buttons that are filled. */
const orOf = () => document.querySelector<HTMLElement>('[data-or="peek"]');
const filledOnes = () =>
  [...document.querySelectorAll<HTMLElement>('main button, main a')].filter((element) =>
    /\bbg-(cta|danger)\b/.test(element.className),
  );

describe('AccountDeletedPage - the new look (docs/design/account.md, round 4)', () => {
  it('is the card without the character: a success, the note about positions, and one orange button', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'החשבון נמחק' });

    expect(orOf()).toBeNull();
    expect(screen.getByRole('note')).toHaveTextContent('לא סוגר פוזיציות ולא מבטל מפתחות בבורסה');
    const home = screen.getByRole('link', { name: 'לעמוד הראשי' });
    expect(filledOnes()).toEqual([home]);
  });
});
