import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from './App.js';
import { createFakeAuthClient, sampleUser } from './test/fakeAuthClient.js';
import { createFakeBotsClient, sampleCatalogBot } from './test/fakeBotsClient.js';

const renderAt = (
  route: string,
  client = createFakeAuthClient(),
  botsClient = createFakeBotsClient(),
) => {
  render(
    <MemoryRouter initialEntries={[route]}>
      <App client={client} botsClient={botsClient} />
    </MemoryRouter>,
  );
  return client;
};

describe('App routing', () => {
  it('serves the home page to a visitor', async () => {
    renderAt('/');

    expect(await screen.findByRole('heading', { level: 1, name: 'מסחר אוטומטי' })).toBeVisible();
  });

  it('serves the public auth pages to a visitor', async () => {
    renderAt('/register');
    expect(await screen.findByRole('heading', { level: 1, name: 'הרשמה' })).toBeVisible();
  });

  it('keeps the verification page behind sign-in', async () => {
    renderAt('/verify-email?token=abc');

    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
  });

  it('shows the verification page to a signed-in user', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser());

    renderAt('/verify-email', client);

    expect(await screen.findByRole('heading', { level: 1, name: 'אימות אימייל' })).toBeVisible();
  });

  it('answers an unknown address with the not-found page', async () => {
    renderAt('/no/such/page');

    expect(await screen.findByRole('heading', { level: 1, name: 'הדף לא נמצא' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'לדף הבית' })).toHaveAttribute('href', '/');
  });

  it('keeps the exchange accounts page behind sign-in and verification', async () => {
    renderAt('/exchange-accounts');
    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
  });

  it('serves the exchange accounts page to a verified user', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));

    renderAt('/exchange-accounts', client);

    expect(await screen.findByRole('heading', { level: 1, name: 'חשבונות בורסה' })).toBeVisible();
  });

  it('keeps the connections page behind sign-in and verification', async () => {
    renderAt('/connections');
    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
  });

  it('serves the connections page to a verified user', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));

    renderAt('/connections', client);

    expect(await screen.findByRole('heading', { level: 1, name: 'החיבורים שלי' })).toBeVisible();
  });

  it('keeps the bots catalog behind sign-in and verification', async () => {
    renderAt('/bots');
    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
  });

  it('serves the bot detail page to a verified user', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    const botsClient = createFakeBotsClient();
    botsClient.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' }));

    renderAt('/bots/bot-1', client, botsClient);

    expect(await screen.findByRole('heading', { level: 1, name: 'BTC 1D' })).toBeVisible();
  });

  it('keeps the admin bots page behind sign-in', async () => {
    renderAt('/admin/bots');
    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
  });

  it('shows a verified non-admin the not-found page for an admin route', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'user', emailVerified: true }));

    renderAt('/admin/bots', client);

    expect(await screen.findByRole('heading', { level: 1, name: 'הדף לא נמצא' })).toBeVisible();
  });

  it('serves the admin bots page to a verified admin', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'admin', emailVerified: true }));

    renderAt('/admin/bots', client);

    expect(await screen.findByRole('heading', { level: 1, name: 'ניהול בוטים' })).toBeVisible();
  });
});
