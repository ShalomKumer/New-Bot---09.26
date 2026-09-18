import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from './App.js';
import { createFakeAuthClient, sampleUser } from './test/fakeAuthClient.js';

const renderAt = (route: string, client = createFakeAuthClient()) => {
  render(
    <MemoryRouter initialEntries={[route]}>
      <App client={client} />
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
});
