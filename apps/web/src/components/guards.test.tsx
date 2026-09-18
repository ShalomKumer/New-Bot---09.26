import { screen, waitFor } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { createFakeAuthClient, sampleUser } from '../test/fakeAuthClient.js';
import { renderApp } from '../test/render.js';
import { RequireAuth, RequireGuest, returnPathOf } from './guards.js';

const LoginProbe = () => {
  const location = useLocation();
  return <p>login page, from={returnPathOf(location.state) ?? 'nowhere'}</p>;
};

const renderRoutes = (route: string, client = createFakeAuthClient()) => {
  renderApp(
    <Routes>
      <Route path="/" element={<p>home page</p>} />
      <Route path="/login" element={<LoginProbe />} />
      <Route element={<RequireGuest />}>
        <Route path="/register" element={<p>register page</p>} />
      </Route>
      <Route element={<RequireAuth />}>
        <Route path="/verify-email" element={<p>verify page</p>} />
      </Route>
    </Routes>,
    { route, client },
  );
  return client;
};

describe('RequireAuth', () => {
  it('shows a spinner until the session is known', () => {
    const client = createFakeAuthClient();
    client.me.mockReturnValue(new Promise(() => undefined));

    renderRoutes('/verify-email', client);

    expect(screen.getByRole('status', { name: 'טוען' })).toBeInTheDocument();
    expect(screen.queryByText('verify page')).not.toBeInTheDocument();
  });

  it('sends a visitor to sign in and remembers where they were going', async () => {
    renderRoutes('/verify-email?token=abc');

    expect(await screen.findByText('login page, from=/verify-email?token=abc')).toBeInTheDocument();
  });

  it('lets a signed-in user through', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser());

    renderRoutes('/verify-email', client);

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });
});

describe('RequireGuest', () => {
  it('lets a visitor through', async () => {
    renderRoutes('/register');

    expect(await screen.findByText('register page')).toBeInTheDocument();
  });

  it('sends a verified user home', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));

    renderRoutes('/register', client);

    expect(await screen.findByText('home page')).toBeInTheDocument();
  });

  it('sends an unverified user to finish verification', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: false }));

    renderRoutes('/register', client);

    await waitFor(() => expect(screen.getByText('verify page')).toBeInTheDocument());
  });
});

describe('returnPathOf', () => {
  it('reads the path and query saved by RequireAuth', () => {
    expect(returnPathOf({ from: { pathname: '/verify-email', search: '?token=x' } })).toBe(
      '/verify-email?token=x',
    );
  });

  it('ignores missing, foreign or non-local state', () => {
    expect(returnPathOf(null)).toBeUndefined();
    expect(returnPathOf(undefined)).toBeUndefined();
    expect(returnPathOf({})).toBeUndefined();
    expect(returnPathOf({ from: { pathname: 'https://evil.test', search: '' } })).toBeUndefined();
    expect(returnPathOf({ from: { pathname: '//evil.test', search: '' } })).toBeUndefined();
  });
});
