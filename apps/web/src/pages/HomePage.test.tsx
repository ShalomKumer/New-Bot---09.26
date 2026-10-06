import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { createFakeAuthClient, sampleUser } from '../test/fakeAuthClient.js';
import { renderApp } from '../test/render.js';
import { HomePage } from './HomePage.js';

describe('HomePage', () => {
  it('invites a visitor to register or sign in', async () => {
    renderApp(<HomePage />);

    expect(await screen.findByRole('heading', { level: 1, name: 'מסחר אוטומטי' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'הרשמה' })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('link', { name: 'התחברות' })).toHaveAttribute('href', '/login');
  });

  it('sends a signed-in but unverified user to finish verification', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ displayName: 'דנה', emailVerified: false }));

    renderApp(
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/verify-email" element={<p>verify email page</p>} />
      </Routes>,
      { client },
    );

    expect(await screen.findByText('verify email page')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'שלום, דנה' })).not.toBeInTheDocument();
  });

  it('shows a verified user that the account is ready, with working links', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));

    renderApp(<HomePage />, { client });

    expect(await screen.findByText(/החשבון מוכן/)).toBeVisible();
    expect(screen.queryByRole('link', { name: 'לאימות' })).not.toBeInTheDocument();

    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'לאסטרטגיות' })).toHaveAttribute('href', '/strategies');
    expect(main.getByRole('link', { name: 'הבוטים שלי' })).toHaveAttribute('href', '/bots');
    expect(main.queryByRole('link', { name: 'חשבונות בורסה' })).not.toBeInTheDocument();
  });
});
