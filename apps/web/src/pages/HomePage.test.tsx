import { screen } from '@testing-library/react';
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

  it('greets a signed-in user and nags about an unverified email', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ displayName: 'דנה', emailVerified: false }));

    renderApp(<HomePage />, { client });

    expect(await screen.findByRole('heading', { level: 1, name: 'שלום, דנה' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('עדיין לא אומת');
    expect(screen.getByRole('link', { name: 'לאימות' })).toHaveAttribute('href', '/verify-email');
    expect(screen.queryByRole('link', { name: 'הרשמה' })).not.toBeInTheDocument();
  });

  it('shows a verified user that the account is ready', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));

    renderApp(<HomePage />, { client });

    expect(await screen.findByText(/החשבון מוכן/)).toBeVisible();
    expect(screen.queryByRole('link', { name: 'לאימות' })).not.toBeInTheDocument();
  });
});
