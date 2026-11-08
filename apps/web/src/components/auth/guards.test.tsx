import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import type { InitialEntry } from 'react-router';
import { describe, expect, it } from 'vitest';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { useAuth } from '../../contexts/AuthContext.js';
import {
  RequireAccepted,
  RequireAdmin,
  RequireAuth,
  RequireGuest,
  RequireVerified,
  returnPathOf,
} from './guards.js';

const LoginProbe = () => {
  const location = useLocation();
  return <p>login page, from={returnPathOf(location.state) ?? 'nowhere'}</p>;
};

const AcceptProbe = () => {
  const location = useLocation();
  return <p>accept page, from={returnPathOf(location.state) ?? 'nowhere'}</p>;
};

const renderRoutes = (route: InitialEntry, client = createFakeAuthClient()) => {
  renderApp(
    <Routes>
      <Route path="/" element={<p>home page</p>} />
      <Route path="/login" element={<LoginProbe />} />
      <Route element={<RequireGuest />}>
        <Route path="/register" element={<p>register page</p>} />
      </Route>
      <Route element={<RequireAuth />}>
        <Route path="/legal/accept" element={<AcceptProbe />} />
      </Route>
      <Route element={<RequireAccepted />}>
        <Route path="/verify-email" element={<p>verify page</p>} />
      </Route>
      <Route element={<RequireVerified />}>
        <Route path="/bots" element={<p>bots page</p>} />
      </Route>
      <Route element={<RequireVerified allowUnacceptedLegal />}>
        <Route path="/my-bots" element={<p>my bots page</p>} />
      </Route>
      <Route element={<RequireAdmin />}>
        <Route path="/admin/bots" element={<p>admin bots page</p>} />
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

describe('RequireVerified', () => {
  it('sends a visitor to sign in and remembers where they were going', async () => {
    renderRoutes('/bots');

    expect(await screen.findByText('login page, from=/bots')).toBeInTheDocument();
  });

  it('sends an unverified user to finish verification', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: false }));

    renderRoutes('/bots', client);

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('lets a verified user through', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));

    renderRoutes('/bots', client);

    expect(await screen.findByText('bots page')).toBeInTheDocument();
  });
});

describe('RequireAdmin', () => {
  it('sends a visitor to sign in', async () => {
    renderRoutes('/admin/bots');

    expect(await screen.findByText('login page, from=/admin/bots')).toBeInTheDocument();
  });

  it('sends an unverified admin to finish verification first', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'admin', emailVerified: false }));

    renderRoutes('/admin/bots', client);

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('shows "not found" to an unverified non-admin too - verification is not pushed on them', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'user', emailVerified: false }));

    renderRoutes('/admin/bots', client);

    expect(await screen.findByText('הדף לא נמצא')).toBeInTheDocument();
    expect(screen.queryByText('verify page')).not.toBeInTheDocument();
    expect(screen.queryByText('admin bots page')).not.toBeInTheDocument();
  });

  it('shows "not found" to a verified non-admin - never a hint the page exists', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'user', emailVerified: true }));

    renderRoutes('/admin/bots', client);

    expect(await screen.findByText('הדף לא נמצא')).toBeInTheDocument();
    expect(screen.queryByText('admin bots page')).not.toBeInTheDocument();
  });

  it('lets a verified admin through', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
    );

    renderRoutes('/admin/bots', client);

    expect(await screen.findByText('admin bots page')).toBeInTheDocument();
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

describe('RequireAdmin - an admin without two-factor', () => {
  it('shows why the admin pages are closed, and the way to open them', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: false }),
    );

    renderRoutes('/admin/bots', client);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'נדרש אימות דו-שלבי' }),
    ).toBeVisible();
    expect(screen.queryByText('admin bots page')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'לעמוד החשבון' })).toHaveAttribute('href', '/account');
    expect(screen.getByRole('link', { name: 'להפעלה בעמוד החשבון' })).toHaveAttribute(
      'href',
      '/account',
    );
  });

  it('keeps a regular user out exactly as before: the page that is not found', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(
      sampleUser({ role: 'user', emailVerified: true, twoFactorEnabled: true }),
    );

    renderRoutes('/admin/bots', client);

    expect(await screen.findByRole('heading', { level: 1, name: 'הדף לא נמצא' })).toBeVisible();
  });
});

describe('documents still to accept', () => {
  const pending = (overrides = {}) =>
    sampleUser({ emailVerified: true, legalPending: ['terms', 'privacy'], ...overrides });

  const signedIn = (user: ReturnType<typeof sampleUser>) => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(user);
    return client;
  };

  it('RequireVerified sends the account to the accept screen and remembers where it was going', async () => {
    renderRoutes('/bots?tab=1', signedIn(pending()));

    expect(await screen.findByText('accept page, from=/bots?tab=1')).toBeInTheDocument();
    expect(screen.queryByText('bots page')).not.toBeInTheDocument();
  });

  it('RequireVerified does that before asking for the email to be verified', async () => {
    renderRoutes('/bots', signedIn(pending({ emailVerified: false })));

    expect(await screen.findByText('accept page, from=/bots')).toBeInTheDocument();
  });

  it('RequireVerified stops an account that has accepted one of the two but not the other', async () => {
    renderRoutes('/bots', signedIn(pending({ legalPending: ['privacy'] })));

    expect(await screen.findByText(/accept page/)).toBeInTheDocument();
  });

  it('RequireVerified lets an account with nothing pending through', async () => {
    renderRoutes('/bots', signedIn(pending({ legalPending: [] })));

    expect(await screen.findByText('bots page')).toBeInTheDocument();
  });

  it('RequireVerified with allowUnacceptedLegal lets the account in - but still asks for a verified email and a session', async () => {
    renderRoutes('/my-bots', signedIn(pending()));
    expect(await screen.findByText('my bots page')).toBeInTheDocument();
  });

  it('RequireVerified with allowUnacceptedLegal still sends an unverified account to verify', async () => {
    renderRoutes('/my-bots', signedIn(pending({ emailVerified: false, legalPending: [] })));
    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('RequireVerified with allowUnacceptedLegal still sends a visitor to sign in', async () => {
    renderRoutes('/my-bots');
    expect(await screen.findByText('login page, from=/my-bots')).toBeInTheDocument();
  });

  it('RequireAccepted sends the account to the accept screen too', async () => {
    renderRoutes('/verify-email', signedIn(pending({ emailVerified: false })));

    expect(await screen.findByText('accept page, from=/verify-email')).toBeInTheDocument();
  });

  it('RequireAuth - the accept screen itself - lets the account in', async () => {
    renderRoutes('/legal/accept', signedIn(pending()));

    expect(await screen.findByText('accept page, from=nowhere')).toBeInTheDocument();
  });

  it('RequireAdmin sends an admin to the accept screen, and a non-admin still sees "not found"', async () => {
    renderRoutes('/admin/bots', signedIn(pending({ role: 'admin', twoFactorEnabled: true })));
    expect(await screen.findByText('accept page, from=/admin/bots')).toBeInTheDocument();
  });

  it('RequireAdmin gives a non-admin with documents to accept the same "not found" as anyone', async () => {
    renderRoutes('/admin/bots', signedIn(pending()));

    expect(await screen.findByRole('heading', { name: 'הדף לא נמצא' })).toBeInTheDocument();
  });

  it('RequireGuest sends the account to the accept screen instead of home', async () => {
    renderRoutes('/register', signedIn(pending()));

    expect(await screen.findByText(/accept page/)).toBeInTheDocument();
  });

  it('RequireGuest hands on the way back it was given, so a deep link survives signing in and accepting', async () => {
    renderRoutes(
      { pathname: '/register', state: { from: { pathname: '/bots', search: '?tab=2' } } },
      signedIn(pending()),
    );

    expect(await screen.findByText('accept page, from=/bots?tab=2')).toBeInTheDocument();
  });
});

describe('after a deliberate sign-out (iron rule S9: no way back for the next person)', () => {
  const SignOutButton = () => {
    const { logout } = useAuth();
    return <button onClick={() => void logout()}>התנתקות</button>;
  };

  it('sends the person to the sign-in with no return path, where an expired session would send them with one', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    renderApp(
      <Routes>
        <Route path="/" element={<p>home page</p>} />
        <Route path="/login" element={<LoginProbe />} />
        <Route element={<RequireVerified />}>
          <Route
            path="/admin/users/:id"
            element={
              <>
                <p>private page</p>
                <SignOutButton />
              </>
            }
          />
        </Route>
      </Routes>,
      { route: '/admin/users/664f1a?search=dana@example.com', client },
    );
    await userEvent.click(await screen.findByRole('button', { name: 'התנתקות' }));

    // Nothing of where they were - an operator's search in the address, a customer's id - is carried on.
    expect(await screen.findByText('login page, from=nowhere')).toBeInTheDocument();
  });

  it('still sends a visitor whose session ended on its own to sign in, with the way back', async () => {
    renderRoutes('/bots?tab=one');

    expect(await screen.findByText('login page, from=/bots?tab=one')).toBeInTheDocument();
  });
});
