import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/http.js';
import { createFakeBotsClient, sampleExchangeAccount } from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { ExchangeAccountForm } from './ExchangeAccountForm.js';

const renderForm = (fixed = true) => {
  const client = createFakeBotsClient();
  const onCreated = vi.fn();
  renderApp(
    <ExchangeAccountForm
      {...(fixed ? { exchange: 'binance' as const } : {})}
      submitLabel="המשך"
      onCreated={onCreated}
    />,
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

describe('ExchangeAccountForm', () => {
  it('offers no exchange picker when the exchange is fixed, and saves on that exchange', async () => {
    const { client, onCreated } = renderForm();
    const saved = sampleExchangeAccount({ id: 'acct-9' });
    client.createExchangeAccount.mockResolvedValue(saved);

    expect(screen.queryByLabelText('בורסה')).not.toBeInTheDocument();
    await fill();
    await userEvent.click(screen.getByRole('button', { name: 'המשך' }));

    expect(client.createExchangeAccount).toHaveBeenCalledWith({
      exchange: 'binance',
      label: 'חשבון בוט BTC',
      subAccountRef: 'sub-1',
      apiKey: 'a-valid-looking-key',
      apiSecret: 'a-valid-looking-secret',
    });
    expect(onCreated).toHaveBeenCalledWith(saved);
  });

  it('lets the user pick the exchange when none is fixed', () => {
    renderForm(false);
    expect(screen.getByLabelText('בורסה')).toBeInTheDocument();
  });

  it('clears the key and secret once the account is saved', async () => {
    const { client } = renderForm();
    client.createExchangeAccount.mockResolvedValue(sampleExchangeAccount());

    await fill();
    await userEvent.click(screen.getByRole('button', { name: 'המשך' }));

    await vi.waitFor(() => expect(screen.getByLabelText('מפתח API')).toHaveValue(''));
    expect(screen.getByLabelText('סוד API')).toHaveValue('');
  });

  it('does not report success, and keeps what was typed, when the exchange rejects the key', async () => {
    const { client, onCreated } = renderForm();
    client.createExchangeAccount.mockRejectedValue(new ApiError(422, 'EXCHANGE_KEY_REJECTED', 'x'));

    await fill();
    await userEvent.click(screen.getByRole('button', { name: 'המשך' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('הבורסה דחתה את המפתח');
    expect(onCreated).not.toHaveBeenCalled();
    expect(screen.getByLabelText('מפתח API')).toHaveValue('a-valid-looking-key');
  });

  it('does not call the API for an incomplete form', async () => {
    const { client, onCreated } = renderForm();

    await userEvent.click(screen.getByRole('button', { name: 'המשך' }));

    expect(client.createExchangeAccount).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
    expect(screen.getByText('נא להזין מפתח API')).toBeInTheDocument();
  });

  it('counts a key without its surrounding spaces, as the API does', async () => {
    const { client, onCreated } = renderForm();

    await userEvent.type(screen.getByLabelText('שם החשבון'), 'חשבון בוט BTC');
    await userEvent.type(screen.getByLabelText('מזהה חשבון המשנה'), 'sub-1');
    // Ten characters, but only blanks: nothing the exchange could have issued.
    await userEvent.type(screen.getByLabelText('מפתח API'), '          ');
    await userEvent.type(screen.getByLabelText('סוד API'), 'a-valid-looking-secret');
    await userEvent.click(screen.getByRole('button', { name: 'המשך' }));

    expect(screen.getByText('נא להזין מפתח API')).toBeInTheDocument();
    expect(client.createExchangeAccount).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
  });
});
