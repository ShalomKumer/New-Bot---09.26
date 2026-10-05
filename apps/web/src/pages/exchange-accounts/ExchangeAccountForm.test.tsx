import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/http.js';
import { createFakeBotsClient, sampleExchangeAccount } from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { ExchangeAccountForm } from './ExchangeAccountForm.js';

const renderForm = () => {
  const client = createFakeBotsClient();
  const onCreated = vi.fn();
  renderApp(
    <Routes>
      <Route
        path="/"
        element={
          <ExchangeAccountForm exchange="binance" submitLabel="המשך" onCreated={onCreated} />
        }
      />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { botsClient: client },
  );
  return { client, onCreated };
};

const fill = async () => {
  await userEvent.type(screen.getByLabelText('שם החשבון'), 'חשבון בוט BTC');
  await userEvent.type(screen.getByLabelText('מזהה חשבון המשנה'), 'sub-1');
  await userEvent.type(screen.getByLabelText('מפתח API'), 'a-valid-looking-key');
  await userEvent.type(screen.getByLabelText('סוד API'), 'a-valid-looking-secret');
};

const submit = () => userEvent.click(screen.getByRole('button', { name: 'המשך' }));

describe('ExchangeAccountForm', () => {
  it('saves on the exchange it was given, with no picker to change it', async () => {
    const { client, onCreated } = renderForm();
    const saved = sampleExchangeAccount({ id: 'acct-9' });
    client.createExchangeAccount.mockResolvedValue(saved);

    expect(screen.queryByLabelText('בורסה')).not.toBeInTheDocument();
    await fill();
    await submit();

    expect(client.createExchangeAccount).toHaveBeenCalledWith({
      exchange: 'binance',
      label: 'חשבון בוט BTC',
      subAccountRef: 'sub-1',
      apiKey: 'a-valid-looking-key',
      apiSecret: 'a-valid-looking-secret',
    });
    expect(onCreated).toHaveBeenCalledWith(saved);
  });

  it('clears the key and secret once the account is saved', async () => {
    const { client } = renderForm();
    client.createExchangeAccount.mockResolvedValue(sampleExchangeAccount());

    await fill();
    await submit();

    await vi.waitFor(() => expect(screen.getByLabelText('מפתח API')).toHaveValue(''));
    expect(screen.getByLabelText('סוד API')).toHaveValue('');
    expect(screen.getByLabelText('שם החשבון')).toHaveValue('');
  });

  it('does not report success, and keeps what was typed, when the exchange rejects the key', async () => {
    const { client, onCreated } = renderForm();
    client.createExchangeAccount.mockRejectedValue(new ApiError(422, 'EXCHANGE_KEY_REJECTED', 'x'));

    await fill();
    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent('הבורסה דחתה את המפתח');
    expect(onCreated).not.toHaveBeenCalled();
    expect(screen.getByLabelText('מפתח API')).toHaveValue('a-valid-looking-key');
  });

  it('does not call the API for an empty form, and names every missing field', async () => {
    const { client, onCreated } = renderForm();

    await submit();

    expect(screen.getByLabelText('שם החשבון')).toHaveAccessibleDescription('נא להזין שם לחשבון');
    expect(screen.getByLabelText('מזהה חשבון המשנה')).toHaveAccessibleDescription(
      'נא להזין את מזהה חשבון המשנה',
    );
    expect(screen.getByLabelText('מפתח API')).toHaveAccessibleDescription('נא להזין מפתח API');
    expect(screen.getByLabelText('סוד API')).toHaveAccessibleDescription('נא להזין סוד API');
    expect(client.createExchangeAccount).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('counts a key without its surrounding spaces, as the API does', async () => {
    const { client, onCreated } = renderForm();

    await userEvent.type(screen.getByLabelText('שם החשבון'), 'חשבון בוט BTC');
    await userEvent.type(screen.getByLabelText('מזהה חשבון המשנה'), 'sub-1');
    // Ten characters, but only blanks: nothing the exchange could have issued.
    await userEvent.type(screen.getByLabelText('מפתח API'), '          ');
    await userEvent.type(screen.getByLabelText('סוד API'), 'a-valid-looking-secret');
    await submit();

    expect(screen.getByText('נא להזין מפתח API')).toBeInTheDocument();
    expect(client.createExchangeAccount).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('maps a VALIDATION_ERROR field back onto the matching input', async () => {
    const { client, onCreated } = renderForm();
    client.createExchangeAccount.mockRejectedValue(
      new ApiError(400, 'VALIDATION_ERROR', 'x', [{ path: 'label', message: 'too short' }]),
    );

    await fill();
    await submit();

    expect(await screen.findByLabelText('שם החשבון')).toHaveAccessibleDescription('השם אינו תקין');
    expect(onCreated).not.toHaveBeenCalled();
  });

  it.each([
    [503, 'SERVICE_UNAVAILABLE', 'השירות אינו זמין כרגע'],
    [422, 'WITHDRAWAL_PERMISSION_DETECTED', 'מאפשר משיכת כספים'],
    [409, 'EXCHANGE_ACCOUNT_TAKEN', 'תת-החשבון הזה כבר מחובר לאתר'],
  ])('shows a friendly message for %i %s', async (status, code, message) => {
    const { client, onCreated } = renderForm();
    client.createExchangeAccount.mockRejectedValue(new ApiError(status, code, 'x'));

    await fill();
    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('redirects to /verify-email when saving reports an unverified email', async () => {
    const { client, onCreated } = renderForm();
    client.createExchangeAccount.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));

    await fill();
    await submit();

    expect(await screen.findByText('verify page')).toBeInTheDocument();
    expect(onCreated).not.toHaveBeenCalled();
  });
});
