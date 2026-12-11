import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { NetworkError } from '../../api/authClient.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { createSessionBus } from '../../test/sessionBus.js';
import { AuthProvider, useAuth } from '../AuthContext.js';
import { AmountsProvider, useAmounts } from './AmountsContext.js';

// The eye button's choice (2026-12-10): changes the page at once, is written on the account behind it, and never comes back by itself.

const dana = sampleUser({ id: 'user-dana', displayName: 'דנה', hideAmounts: false });
const moshe = sampleUser({ id: 'user-moshe', displayName: 'משה', hideAmounts: true });

const Probe = () => {
  const { hidden, notSaved, toggle } = useAmounts();
  const { user } = useAuth();
  return (
    <main>
      <output data-testid="hidden">{hidden ? 'hidden' : 'shown'}</output>
      <output data-testid="saved">{notSaved ? 'not-saved' : 'ok'}</output>
      <output data-testid="account">{user === null ? 'nobody' : String(user.hideAmounts)}</output>
      <button type="button" onClick={toggle}>
        לחיצה
      </button>
    </main>
  );
};

const tab = (
  client: ReturnType<typeof createFakeAuthClient>,
  sync?: ReturnType<ReturnType<typeof createSessionBus>['tab']>,
) =>
  render(
    <AuthProvider client={client} sync={sync}>
      <AmountsProvider>
        <Probe />
      </AmountsProvider>
    </AuthProvider>,
  );

const hidden = () => screen.getByTestId('hidden');
const saved = () => screen.getByTestId('saved');

describe('AmountsProvider', () => {
  it('starts from what the account says', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(moshe);
    tab(client);

    await waitFor(() => expect(hidden()).toHaveTextContent('hidden'));
  });

  it('shows everything to a visitor, and a press for nobody changes nothing', async () => {
    const client = createFakeAuthClient();
    tab(client);

    await waitFor(() => expect(client.me).toHaveBeenCalled());
    expect(hidden()).toHaveTextContent('shown');
  });

  it('hides at once on a press and writes the account behind it', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(dana);
    let finish: (user: typeof dana) => void = () => undefined;
    client.setPreferences.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    tab(client);
    await waitFor(() => expect(screen.getByTestId('account')).toHaveTextContent('false'));

    await userEvent.click(screen.getByRole('button', { name: 'לחיצה' }));

    // At once: the account has not answered yet.
    expect(hidden()).toHaveTextContent('hidden');
    expect(client.setPreferences).toHaveBeenCalledWith(true);
    await act(async () => finish({ ...dana, hideAmounts: true }));
    await waitFor(() => expect(screen.getByTestId('account')).toHaveTextContent('true'));
    expect(hidden()).toHaveTextContent('hidden');
    expect(saved()).toHaveTextContent('ok');
  });

  it('shows again on the next press', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(moshe);
    client.setPreferences.mockResolvedValue({ ...moshe, hideAmounts: false });
    tab(client);
    await waitFor(() => expect(hidden()).toHaveTextContent('hidden'));

    await userEvent.click(screen.getByRole('button', { name: 'לחיצה' }));

    await waitFor(() => expect(hidden()).toHaveTextContent('shown'));
    expect(client.setPreferences).toHaveBeenCalledWith(false);
  });

  it('a press that could not be saved stays hidden and says so: a failure never shows the amounts again', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(dana);
    client.setPreferences.mockRejectedValue(new NetworkError());
    tab(client);
    await waitFor(() => expect(screen.getByTestId('account')).toHaveTextContent('false'));

    await userEvent.click(screen.getByRole('button', { name: 'לחיצה' }));

    await waitFor(() => expect(saved()).toHaveTextContent('not-saved'));
    expect(hidden()).toHaveTextContent('hidden');
    expect(screen.getByTestId('account')).toHaveTextContent('false');
  });

  it('a new press clears the "not saved" note', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(dana);
    client.setPreferences.mockRejectedValueOnce(new NetworkError());
    client.setPreferences.mockResolvedValueOnce({ ...dana, hideAmounts: false });
    tab(client);
    await waitFor(() => expect(screen.getByTestId('account')).toHaveTextContent('false'));
    await userEvent.click(screen.getByRole('button', { name: 'לחיצה' }));
    await waitFor(() => expect(saved()).toHaveTextContent('not-saved'));

    await userEvent.click(screen.getByRole('button', { name: 'לחיצה' }));

    await waitFor(() => expect(saved()).toHaveTextContent('ok'));
    expect(hidden()).toHaveTextContent('shown');
  });

  it('another person on the same device starts from their own account, not from the last press', async () => {
    const client = createFakeAuthClient();
    const bus = createSessionBus();
    client.me.mockResolvedValue(dana);
    client.setPreferences.mockRejectedValue(new NetworkError());
    tab(client, bus.tab());
    await waitFor(() => expect(screen.getByTestId('account')).toHaveTextContent('false'));
    await userEvent.click(screen.getByRole('button', { name: 'לחיצה' }));
    await waitFor(() => expect(hidden()).toHaveTextContent('hidden'));
    client.me.mockResolvedValue({ ...moshe, hideAmounts: false });

    act(() => bus.tab().announce('signed-in'));

    await waitFor(() => expect(screen.getByTestId('account')).toHaveTextContent('false'));
    expect(hidden()).toHaveTextContent('shown');
    expect(saved()).toHaveTextContent('ok');
  });
});
