import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { AccountDeletedPage } from './AccountDeletedPage.js';

const renderPage = (state?: unknown) => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
  renderApp(
    <Routes>
      <Route path="/account-deleted" element={<AccountDeletedPage />} />
    </Routes>,
    {
      route: state === undefined ? '/account-deleted' : { pathname: '/account-deleted', state },
      client,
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

  it('changes nothing when the address is opened by hand', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'החשבון נמחק' });

    // Still who the server says they are: nothing here forgets a session on its own.
    expect(await screen.findByRole('button', { name: 'התנתקות' })).toBeInTheDocument();
  });
});
