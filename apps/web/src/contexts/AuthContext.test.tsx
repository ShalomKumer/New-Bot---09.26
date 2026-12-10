import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError } from '../api/authClient.js';
import { createFakeAuthClient, sampleUser, unauthorized } from '../test/fakeAuthClient.js';
import { AuthProvider, useAuth } from './AuthContext.js';

const Probe = () => {
  const auth = useAuth();
  const swallow = (action: () => Promise<unknown>) => () => action().catch(() => undefined);

  return (
    <div>
      <output data-testid="state">
        {auth.loading ? 'loading' : auth.user === null ? 'signed-out' : auth.user.email}
      </output>
      <output data-testid="verified">{String(auth.user?.emailVerified ?? '')}</output>
      <output data-testid="pending">{auth.user?.legalPending.join(',') ?? ''}</output>
      <button
        onClick={swallow(() => auth.acceptLegal({ terms: '2026-10-10', privacy: '2026-10-10' }))}
      >
        accept
      </button>
      <button onClick={swallow(() => auth.refreshUser())}>refresh</button>
      <button onClick={swallow(() => auth.login({ email: 'dana@example.com', password: 'pw' }))}>
        login
      </button>
      <button
        onClick={swallow(() =>
          auth.register({
            email: 'dana@example.com',
            password: 'pw',
            displayName: 'דנה',
            legal: { terms: '2026-10-10', privacy: '2026-10-10' },
          }),
        )}
      >
        register
      </button>
      <button onClick={swallow(() => auth.logout())}>logout</button>
      <button onClick={swallow(() => auth.verifyEmail('token'))}>verify</button>
      <button onClick={swallow(() => auth.resendVerification())}>resend</button>
      <button onClick={swallow(() => auth.requestPasswordReset('dana@example.com'))}>forgot</button>
      <button onClick={swallow(() => auth.resetPassword('token', 'a brand new passphrase'))}>
        reset
      </button>
      <button onClick={swallow(() => auth.account())}>account</button>
      <button onClick={swallow(() => auth.updateDisplayName('דנה כהן'))}>rename</button>
      <button onClick={swallow(() => auth.changePassword('old passphrase', 'new passphrase'))}>
        change
      </button>
      <button onClick={swallow(() => auth.signOutOthers())}>others</button>
      <button onClick={swallow(() => auth.addPassword('a brand new passphrase 42'))}>add</button>
    </div>
  );
};

const renderProbe = (client = createFakeAuthClient()) => {
  render(
    <AuthProvider client={client}>
      <Probe />
    </AuthProvider>,
  );
  return client;
};

const state = () => screen.getByTestId('state');

describe('AuthProvider', () => {
  it('starts loading, then reports the signed-in user from the session check', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser());

    renderProbe(client);

    expect(state()).toHaveTextContent('loading');
    await waitFor(() => expect(state()).toHaveTextContent('dana@example.com'));
  });

  it('reports signed out when there is no session', async () => {
    renderProbe();

    await waitFor(() => expect(state()).toHaveTextContent('signed-out'));
  });

  it('reports signed out when the API is unreachable', async () => {
    const client = createFakeAuthClient();
    client.me.mockRejectedValue(new NetworkError());

    renderProbe(client);

    await waitFor(() => expect(state()).toHaveTextContent('signed-out'));
  });

  it('login and register adopt the returned user', async () => {
    const client = createFakeAuthClient();
    client.login.mockResolvedValue(sampleUser({ email: 'login@example.com' }));
    client.register.mockResolvedValue(sampleUser({ email: 'new@example.com' }));
    renderProbe(client);
    await waitFor(() => expect(state()).toHaveTextContent('signed-out'));

    await userEvent.click(screen.getByRole('button', { name: 'login' }));
    expect(state()).toHaveTextContent('login@example.com');

    await userEvent.click(screen.getByRole('button', { name: 'register' }));
    expect(state()).toHaveTextContent('new@example.com');
  });

  it('a failed login leaves the user signed out', async () => {
    const client = createFakeAuthClient();
    client.login.mockRejectedValue(new ApiError(401, 'INVALID_CREDENTIALS', 'x'));
    renderProbe(client);
    await waitFor(() => expect(state()).toHaveTextContent('signed-out'));

    await userEvent.click(screen.getByRole('button', { name: 'login' }));

    expect(state()).toHaveTextContent('signed-out');
  });

  it('logout forgets the user once the API has ended the sign-in', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser());
    renderProbe(client);
    await waitFor(() => expect(state()).toHaveTextContent('dana@example.com'));

    await userEvent.click(screen.getByRole('button', { name: 'logout' }));

    await waitFor(() => expect(state()).toHaveTextContent('signed-out'));
    expect(client.logout).toHaveBeenCalledOnce();
  });

  // Iron rule S9: the cookies are still there when the call failed, so the user is still signed in.
  it.each([
    ['no network', () => new NetworkError()],
    ['a server error', () => new ApiError(500, 'INTERNAL_ERROR', 'x')],
    ['the limiter', () => new ApiError(429, 'TOO_MANY_REQUESTS', 'x')],
  ])(
    'logout keeps the user, and fails, when the API could not end the sign-in (%s)',
    async (_name, error) => {
      const client = createFakeAuthClient();
      client.me.mockResolvedValue(sampleUser());
      client.logout.mockRejectedValue(error());
      let outcome: unknown = 'pending';
      const Asker = () => {
        const auth = useAuth();
        return (
          <button
            onClick={() =>
              auth.logout().then(
                () => (outcome = 'resolved'),
                (rejection: unknown) => (outcome = rejection),
              )
            }
          >
            ask
          </button>
        );
      };
      render(
        <AuthProvider client={client}>
          <Probe />
          <Asker />
        </AuthProvider>,
      );
      await waitFor(() => expect(state()).toHaveTextContent('dana@example.com'));

      await userEvent.click(screen.getByRole('button', { name: 'ask' }));

      await waitFor(() => expect(outcome).not.toBe('pending'));
      expect(outcome).toBeInstanceOf(Error);
      expect(state()).toHaveTextContent('dana@example.com');
    },
  );

  it('verifyEmail replaces the user with the verified one', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser());
    client.verifyEmail.mockResolvedValue(sampleUser({ emailVerified: true }));
    renderProbe(client);
    await waitFor(() => expect(screen.getByTestId('verified')).toHaveTextContent('false'));

    await userEvent.click(screen.getByRole('button', { name: 'verify' }));

    expect(screen.getByTestId('verified')).toHaveTextContent('true');
    expect(client.verifyEmail).toHaveBeenCalledWith('token');
  });

  it('a 401 from a signed-in action means the session is gone', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser());
    client.resendVerification.mockRejectedValue(unauthorized());
    renderProbe(client);
    await waitFor(() => expect(state()).toHaveTextContent('dana@example.com'));

    await userEvent.click(screen.getByRole('button', { name: 'resend' }));

    expect(state()).toHaveTextContent('signed-out');
  });

  it('other failures of a signed-in action keep the session', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser());
    client.resendVerification.mockRejectedValue(new ApiError(429, 'VERIFICATION_COOLDOWN', 'x'));
    renderProbe(client);
    await waitFor(() => expect(state()).toHaveTextContent('dana@example.com'));

    await userEvent.click(screen.getByRole('button', { name: 'resend' }));

    expect(state()).toHaveTextContent('dana@example.com');
  });

  it('passes the password-reset calls through, and a 401 from them keeps the session', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser());
    client.requestPasswordReset.mockRejectedValue(unauthorized());
    client.resetPassword.mockRejectedValue(unauthorized());
    renderProbe(client);
    await waitFor(() => expect(state()).toHaveTextContent('dana@example.com'));

    await userEvent.click(screen.getByRole('button', { name: 'forgot' }));
    await userEvent.click(screen.getByRole('button', { name: 'reset' }));

    expect(client.requestPasswordReset).toHaveBeenCalledWith('dana@example.com', undefined);
    expect(client.resetPassword).toHaveBeenCalledWith('token', 'a brand new passphrase');
    // These calls are public: a 401 says nothing about the session.
    expect(state()).toHaveTextContent('dana@example.com');
  });

  it('adopts the renamed user: the name shown everywhere follows', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ displayName: 'דנה' }));
    client.updateDisplayName.mockResolvedValue(
      sampleUser({ displayName: 'דנה כהן', email: 'renamed@example.com' }),
    );
    renderProbe(client);
    await waitFor(() => expect(state()).toHaveTextContent('dana@example.com'));

    await userEvent.click(screen.getByRole('button', { name: 'rename' }));

    expect(client.updateDisplayName).toHaveBeenCalledWith('דנה כהן');
    await waitFor(() => expect(state()).toHaveTextContent('renamed@example.com'));
  });

  it.each([
    ['account', 'account'],
    ['rename', 'updateDisplayName'],
    ['change', 'changePassword'],
    ['others', 'signOutOthers'],
    ['add', 'addPassword'],
  ] as const)(
    'forgets the user when the API says the session is gone (%s)',
    async (button, method) => {
      const client = createFakeAuthClient();
      client.me.mockResolvedValue(sampleUser());
      client[method].mockRejectedValue(unauthorized());
      renderProbe(client);
      await waitFor(() => expect(state()).toHaveTextContent('dana@example.com'));

      await userEvent.click(screen.getByRole('button', { name: button }));

      await waitFor(() => expect(state()).toHaveTextContent('signed-out'));
    },
  );

  it('keeps the user for a wrong current password: that is not a lost session', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser());
    client.changePassword.mockRejectedValue(
      new ApiError(400, 'INCORRECT_PASSWORD', 'The current password is incorrect'),
    );
    renderProbe(client);
    await waitFor(() => expect(state()).toHaveTextContent('dana@example.com'));

    await userEvent.click(screen.getByRole('button', { name: 'change' }));

    expect(client.changePassword).toHaveBeenCalledWith('old passphrase', 'new passphrase');
    expect(state()).toHaveTextContent('dana@example.com');
  });

  it('keeps the user when Google has to be shown again: that is not a lost session', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser());
    client.addPassword.mockRejectedValue(
      new ApiError(403, 'REAUTH_REQUIRED', 'Sign in with Google again to add a password'),
    );
    renderProbe(client);
    await waitFor(() => expect(state()).toHaveTextContent('dana@example.com'));

    await userEvent.click(screen.getByRole('button', { name: 'add' }));

    expect(client.addPassword).toHaveBeenCalledWith('a brand new passphrase 42');
    expect(state()).toHaveTextContent('dana@example.com');
  });

  it('accepting the documents adopts the user who has nothing left to accept', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ legalPending: ['terms', 'privacy'] }));
    client.acceptLegal.mockResolvedValue(sampleUser({ legalPending: [] }));
    renderProbe(client);
    await waitFor(() => expect(screen.getByTestId('pending')).toHaveTextContent('terms,privacy'));

    await userEvent.click(screen.getByRole('button', { name: 'accept' }));

    expect(client.acceptLegal).toHaveBeenCalledWith({ terms: '2026-10-10', privacy: '2026-10-10' });
    expect(screen.getByTestId('pending')).toBeEmptyDOMElement();
  });

  it('keeps the user, and what is pending, when accepting fails', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ legalPending: ['terms'] }));
    client.acceptLegal.mockRejectedValue(new ApiError(409, 'LEGAL_VERSION_OUTDATED', 'x'));
    renderProbe(client);
    await waitFor(() => expect(screen.getByTestId('pending')).toHaveTextContent('terms'));

    await userEvent.click(screen.getByRole('button', { name: 'accept' }));

    expect(state()).toHaveTextContent('dana@example.com');
    expect(screen.getByTestId('pending')).toHaveTextContent('terms');
  });

  it('a 401 while accepting means the session is gone', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ legalPending: ['terms'] }));
    client.acceptLegal.mockRejectedValue(unauthorized());
    renderProbe(client);
    await waitFor(() => expect(state()).toHaveTextContent('dana@example.com'));

    await userEvent.click(screen.getByRole('button', { name: 'accept' }));

    expect(state()).toHaveTextContent('signed-out');
  });

  it('refreshing asks the API who is signed in and adopts the answer', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValueOnce(sampleUser({ legalPending: [] }));
    renderProbe(client);
    await waitFor(() => expect(state()).toHaveTextContent('dana@example.com'));
    client.me.mockResolvedValueOnce(sampleUser({ legalPending: ['privacy'] }));

    await userEvent.click(screen.getByRole('button', { name: 'refresh' }));

    expect(screen.getByTestId('pending')).toHaveTextContent('privacy');
  });

  it('refreshing keeps the user when the API cannot be reached, and forgets them on a 401', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValueOnce(sampleUser());
    renderProbe(client);
    await waitFor(() => expect(state()).toHaveTextContent('dana@example.com'));

    client.me.mockRejectedValueOnce(new NetworkError());
    await userEvent.click(screen.getByRole('button', { name: 'refresh' }));
    expect(state()).toHaveTextContent('dana@example.com');

    client.me.mockRejectedValueOnce(unauthorized());
    await userEvent.click(screen.getByRole('button', { name: 'refresh' }));
    expect(state()).toHaveTextContent('signed-out');
  });

  it('refuses to be used outside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => render(<Probe />)).toThrow('useAuth must be used within an AuthProvider');
  });
});

describe('AuthProvider - two-factor', () => {
  const TwoFactorProbe = () => {
    const auth = useAuth();
    const swallow = (action: () => Promise<unknown>) => () => action().catch(() => undefined);
    return (
      <div>
        <output data-testid="state">
          {auth.loading ? 'loading' : auth.user === null ? 'signed-out' : auth.user.email}
        </output>
        <output data-testid="enabled">{String(auth.user?.twoFactorEnabled ?? '')}</output>
        <button onClick={swallow(() => auth.login({ email: 'dana@example.com', password: 'pw' }))}>
          login
        </button>
        <button onClick={swallow(() => auth.verifyTwoFactor('123456'))}>verify</button>
        <button onClick={swallow(() => auth.startTwoFactorSetup('pw'))}>setup</button>
        <button onClick={swallow(() => auth.enableTwoFactor('123456'))}>enable</button>
        <button onClick={swallow(() => auth.disableTwoFactor('pw', '123456'))}>disable</button>
      </div>
    );
  };

  const renderTwoFactorProbe = (client = createFakeAuthClient()) => {
    render(
      <AuthProvider client={client}>
        <TwoFactorProbe />
      </AuthProvider>,
    );
    return client;
  };

  it('does not sign anyone in while a code is still owed', async () => {
    const client = createFakeAuthClient();
    client.login.mockResolvedValue({ twoFactorRequired: true });
    renderTwoFactorProbe(client);
    await waitFor(() => expect(state()).toHaveTextContent('signed-out'));

    await userEvent.click(screen.getByRole('button', { name: 'login' }));

    expect(client.login).toHaveBeenCalled();
    expect(state()).toHaveTextContent('signed-out');
  });

  it('signs the user in when the code finishes the sign-in', async () => {
    const client = createFakeAuthClient();
    client.verifyTwoFactor.mockResolvedValue(sampleUser({ twoFactorEnabled: true }));
    renderTwoFactorProbe(client);
    await waitFor(() => expect(state()).toHaveTextContent('signed-out'));

    await userEvent.click(screen.getByRole('button', { name: 'verify' }));

    await waitFor(() => expect(state()).toHaveTextContent('dana@example.com'));
    expect(client.verifyTwoFactor).toHaveBeenCalledWith('123456');
  });

  it('adopts the user that turning two-factor on or off returns', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'admin', twoFactorEnabled: false }));
    client.enableTwoFactor.mockResolvedValue({
      user: sampleUser({ role: 'admin', twoFactorEnabled: true }),
      backupCodes: ['abcde-fghjk'],
    });
    client.disableTwoFactor.mockResolvedValue(
      sampleUser({ role: 'admin', twoFactorEnabled: false }),
    );
    renderTwoFactorProbe(client);
    await waitFor(() => expect(state()).toHaveTextContent('dana@example.com'));

    await userEvent.click(screen.getByRole('button', { name: 'enable' }));
    await waitFor(() => expect(screen.getByTestId('enabled')).toHaveTextContent('true'));

    await userEvent.click(screen.getByRole('button', { name: 'disable' }));
    await waitFor(() => expect(screen.getByTestId('enabled')).toHaveTextContent('false'));
  });

  it.each([
    ['setup', 'startTwoFactorSetup'],
    ['enable', 'enableTwoFactor'],
    ['disable', 'disableTwoFactor'],
  ] as const)(
    'forgets the user when the API says the session is gone (%s)',
    async (button, method) => {
      const client = createFakeAuthClient();
      client.me.mockResolvedValue(sampleUser({ role: 'admin' }));
      client[method].mockRejectedValue(unauthorized());
      renderTwoFactorProbe(client);
      await waitFor(() => expect(state()).toHaveTextContent('dana@example.com'));

      await userEvent.click(screen.getByRole('button', { name: button }));

      await waitFor(() => expect(state()).toHaveTextContent('signed-out'));
    },
  );
});

describe('AuthProvider - sessionEpoch', () => {
  const EpochProbe = () => {
    const auth = useAuth();
    const swallow = (action: () => Promise<unknown>) => () => action().catch(() => undefined);
    return (
      <div>
        <output data-testid="epoch">{auth.sessionEpoch}</output>
        <button onClick={swallow(() => auth.changePassword('old passphrase', 'new passphrase'))}>
          change
        </button>
        <button onClick={swallow(() => auth.addPassword('a brand new passphrase 42'))}>add</button>
        <button onClick={swallow(() => auth.enableTwoFactor('123456'))}>enable</button>
        <button onClick={swallow(() => auth.disableTwoFactor('pw', '123456'))}>disable</button>
        <button onClick={swallow(() => auth.signOutOthers())}>others</button>
        <button onClick={swallow(() => auth.updateDisplayName('דנה כהן'))}>rename</button>
        <button onClick={swallow(() => auth.startTwoFactorSetup('pw'))}>setup</button>
      </div>
    );
  };

  const renderEpoch = async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    client.enableTwoFactor.mockResolvedValue({
      user: sampleUser({ emailVerified: true, twoFactorEnabled: true }),
      backupCodes: ['aaaaa-bbbbb'],
    });
    client.disableTwoFactor.mockResolvedValue(sampleUser({ emailVerified: true }));
    client.updateDisplayName.mockResolvedValue(sampleUser({ displayName: 'דנה כהן' }));
    client.startTwoFactorSetup.mockResolvedValue({ secret: 'S', otpauthUrl: 'otpauth://x' });
    render(
      <AuthProvider client={client}>
        <EpochProbe />
      </AuthProvider>,
    );
    await waitFor(() => expect(client.me).toHaveBeenCalled());
    return client;
  };
  const epoch = () => screen.getByTestId('epoch');

  it('starts at zero', async () => {
    await renderEpoch();
    expect(epoch()).toHaveTextContent('0');
  });

  it.each([
    ['changing the password', 'change'],
    ['adding a password', 'add'],
    ['turning two-factor on', 'enable'],
    ['turning two-factor off', 'disable'],
    ['signing out all the others', 'others'],
  ])(
    'moves when %s succeeds: every other sign-in ended and this browser has a new one',
    async (_label, button) => {
      await renderEpoch();

      await userEvent.click(screen.getByRole('button', { name: button }));

      await waitFor(() => expect(epoch()).toHaveTextContent('1'));
    },
  );

  it('does not move when the call fails: nothing was ended', async () => {
    const client = await renderEpoch();
    client.changePassword.mockRejectedValueOnce(new NetworkError());
    client.signOutOthers.mockRejectedValueOnce(new ApiError(500, 'INTERNAL', 'x'));

    await userEvent.click(screen.getByRole('button', { name: 'change' }));
    await userEvent.click(screen.getByRole('button', { name: 'others' }));
    await waitFor(() => expect(client.signOutOthers).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(epoch()).toHaveTextContent('0');
  });

  it('does not move for a change that keeps every sign-in', async () => {
    const client = await renderEpoch();

    await userEvent.click(screen.getByRole('button', { name: 'rename' }));
    await userEvent.click(screen.getByRole('button', { name: 'setup' }));
    await waitFor(() => expect(client.startTwoFactorSetup).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(epoch()).toHaveTextContent('0');
  });
});
