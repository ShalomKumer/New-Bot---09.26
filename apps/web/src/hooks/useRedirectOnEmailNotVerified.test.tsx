import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/http.js';
import { createFakeAuthClient, sampleUser } from '../test/fakeAuthClient.js';
import { renderApp } from '../test/render.js';
import { useRedirectOnEmailNotVerified } from './useRedirectOnEmailNotVerified.js';

const Page = ({ error }: { readonly error: unknown }) => {
  const redirect = useRedirectOnEmailNotVerified();
  return (
    <button
      onClick={() => {
        // A page's `catch`: the answer says whether the hook took the error over.
        if (!redirect(error)) document.title = 'not handled';
      }}
    >
      go
    </button>
  );
};

const Accept = () => {
  const { state } = useLocation();
  return <p>accept page {JSON.stringify(state)}</p>;
};

const renderWith = (error: unknown, client = createFakeAuthClient()) => {
  renderApp(
    <Routes>
      <Route path="/bots" element={<Page error={error} />} />
      <Route path="/verify-email" element={<p>verify page</p>} />
      <Route path="/legal/accept" element={<Accept />} />
    </Routes>,
    { route: '/bots?tab=2', client },
  );
  return client;
};

describe('useRedirectOnEmailNotVerified', () => {
  it('sends an unverified account to verify its email', async () => {
    renderWith(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));

    await userEvent.click(screen.getByRole('button', { name: 'go' }));

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('asks who is signed in again, then sends the account to accept - remembering the page it was on', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    renderWith(new ApiError(403, 'LEGAL_CONSENT_REQUIRED', 'x'), client);
    await waitFor(() => expect(client.me).toHaveBeenCalledTimes(1));
    client.me.mockResolvedValue(sampleUser({ emailVerified: true, legalPending: ['privacy'] }));

    await userEvent.click(screen.getByRole('button', { name: 'go' }));

    const accept = await screen.findByText(/accept page/);
    expect(client.me).toHaveBeenCalledTimes(2);
    expect(accept).toHaveTextContent('"pathname":"/bots","search":"?tab=2"');
  });

  it('leaves the page its own message for it, rather than hiding the error, while it asks', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    renderWith(new ApiError(403, 'LEGAL_CONSENT_REQUIRED', 'x'), client);
    await waitFor(() => expect(client.me).toHaveBeenCalledTimes(1));
    client.me.mockResolvedValue(sampleUser({ emailVerified: true, legalPending: ['terms'] }));

    await userEvent.click(screen.getByRole('button', { name: 'go' }));

    expect(document.title).toBe('not handled');
  });

  it('does not go to the accept screen when the API says nothing is pending - the two would send each other back', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true, legalPending: [] }));
    renderWith(new ApiError(403, 'LEGAL_CONSENT_REQUIRED', 'x'), client);
    await waitFor(() => expect(client.me).toHaveBeenCalledTimes(1));

    await userEvent.click(screen.getByRole('button', { name: 'go' }));
    await waitFor(() => expect(client.me).toHaveBeenCalledTimes(2));

    expect(screen.queryByText(/accept page/)).not.toBeInTheDocument();
    expect(document.title).toBe('not handled');
  });

  it('does not go to the accept screen when the question could not be asked', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValueOnce(sampleUser({ emailVerified: true, legalPending: ['terms'] }));
    renderWith(new ApiError(403, 'LEGAL_CONSENT_REQUIRED', 'x'), client);
    await waitFor(() => expect(client.me).toHaveBeenCalledTimes(1));
    client.me.mockRejectedValueOnce(new ApiError(500, 'INTERNAL', 'x'));

    await userEvent.click(screen.getByRole('button', { name: 'go' }));
    await waitFor(() => expect(client.me).toHaveBeenCalledTimes(2));

    expect(screen.queryByText(/accept page/)).not.toBeInTheDocument();
  });

  it('leaves every other error to the page', async () => {
    renderWith(new ApiError(500, 'INTERNAL', 'x'));

    await userEvent.click(screen.getByRole('button', { name: 'go' }));

    expect(document.title).toBe('not handled');
    expect(screen.queryByText('verify page')).not.toBeInTheDocument();
    expect(screen.queryByText(/accept page/)).not.toBeInTheDocument();
  });

  it('leaves an error that is not from the API to the page', async () => {
    renderWith(new Error('boom'));

    await userEvent.click(screen.getByRole('button', { name: 'go' }));

    expect(document.title).toBe('not handled');
  });
});
