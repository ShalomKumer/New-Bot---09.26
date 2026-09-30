import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/http.js';
import { createFakeBotsClient, sampleExchangeAccount } from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { ExchangeAccountsPage } from './ExchangeAccountsPage.js';

const renderPage = (botsClient = createFakeBotsClient()) => {
  renderApp(
    <Routes>
      <Route path="/exchange-accounts" element={<ExchangeAccountsPage />} />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { route: '/exchange-accounts', botsClient },
  );
  return botsClient;
};

const fields = () => ({
  exchange: screen.getByLabelText('בורסה'),
  label: screen.getByLabelText('שם החשבון'),
  subAccountRef: screen.getByLabelText('מזהה חשבון המשנה'),
  apiKey: screen.getByLabelText('מפתח API'),
  apiSecret: screen.getByLabelText('סוד API'),
  submit: screen.getByRole('button', { name: 'חיבור חשבון' }),
});

const fillValidForm = async () => {
  const f = fields();
  await userEvent.type(f.label, 'חשבון בוט BTC');
  await userEvent.type(f.subAccountRef, 'sub-1');
  await userEvent.type(f.apiKey, 'a-valid-looking-key');
  await userEvent.type(f.apiSecret, 'a-valid-looking-secret');
  return f;
};

// Both the list and the (gated) add-account form show their own spinner
// while the initial load is in flight.
const waitForLoaded = async () =>
  waitFor(() => expect(screen.queryAllByRole('status', { name: 'טוען' })).toHaveLength(0));

describe('ExchangeAccountsPage', () => {
  it('shows a spinner, then the empty state when there are no accounts', async () => {
    const client = renderPage();

    expect(screen.getAllByRole('status', { name: 'טוען' }).length).toBeGreaterThan(0);
    await waitForLoaded();

    expect(screen.getByText('עדיין לא חיברת חשבון בורסה.')).toBeInTheDocument();
    expect(client.listExchangeAccounts).toHaveBeenCalledTimes(1);
  });

  it('lists existing accounts, flagging an unusable one', async () => {
    const client = createFakeBotsClient();
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ id: 'acct-1', label: 'חשבון ראשי' }),
      sampleExchangeAccount({ id: 'acct-2', label: 'חשבון שני', isUsable: false }),
    ]);
    renderPage(client);
    await waitForLoaded();

    expect(screen.getByText('חשבון ראשי')).toBeInTheDocument();
    expect(screen.getByText('חשבון שני')).toBeInTheDocument();
    expect(screen.getByText('לא תקין')).toBeInTheDocument();
  });

  it('refuses an empty submit without calling the API', async () => {
    const client = renderPage();
    await waitForLoaded();

    await userEvent.click(fields().submit);

    const f = fields();
    expect(f.label).toHaveAccessibleDescription('נא להזין שם לחשבון');
    expect(f.subAccountRef).toHaveAccessibleDescription('נא להזין את מזהה חשבון המשנה');
    expect(f.apiKey).toHaveAccessibleDescription('נא להזין מפתח API');
    expect(f.apiSecret).toHaveAccessibleDescription('נא להזין סוד API');
    expect(client.createExchangeAccount).not.toHaveBeenCalled();
  });

  it('adds a new account and clears the form', async () => {
    const client = createFakeBotsClient();
    const created = sampleExchangeAccount({ id: 'new-acct', label: 'חשבון בוט BTC' });
    client.createExchangeAccount.mockResolvedValue(created);
    renderPage(client);
    await waitForLoaded();

    const f = await fillValidForm();
    await userEvent.click(f.submit);

    expect(await screen.findByText('חשבון בוט BTC')).toBeInTheDocument();
    expect(client.createExchangeAccount).toHaveBeenCalledWith({
      exchange: 'binance',
      label: 'חשבון בוט BTC',
      subAccountRef: 'sub-1',
      apiKey: 'a-valid-looking-key',
      apiSecret: 'a-valid-looking-secret',
    });
    expect(screen.getByLabelText('שם החשבון')).toHaveValue('');
  });

  it('maps a VALIDATION_ERROR field back onto the matching input', async () => {
    const client = createFakeBotsClient();
    client.createExchangeAccount.mockRejectedValue(
      new ApiError(400, 'VALIDATION_ERROR', 'x', [{ path: 'label', message: 'too short' }]),
    );
    renderPage(client);
    await waitForLoaded();

    const f = await fillValidForm();
    await userEvent.click(f.submit);

    expect(await screen.findByLabelText('שם החשבון')).toHaveAccessibleDescription('השם אינו תקין');
  });

  it('shows a friendly message when no exchange adapter is registered yet', async () => {
    const client = createFakeBotsClient();
    client.createExchangeAccount.mockRejectedValue(new ApiError(503, 'SERVICE_UNAVAILABLE', 'x'));
    renderPage(client);
    await waitForLoaded();

    const f = await fillValidForm();
    await userEvent.click(f.submit);

    expect(await screen.findByRole('alert')).toHaveTextContent('השירות אינו זמין כרגע');
  });

  it('shows that a key with withdrawal permission was refused', async () => {
    const client = createFakeBotsClient();
    client.createExchangeAccount.mockRejectedValue(
      new ApiError(422, 'WITHDRAWAL_PERMISSION_DETECTED', 'x'),
    );
    renderPage(client);
    await waitForLoaded();

    const f = await fillValidForm();
    await userEvent.click(f.submit);

    expect(await screen.findByRole('alert')).toHaveTextContent('מאפשר משיכת כספים');
  });

  it('redirects to /verify-email when loading reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.listExchangeAccounts.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('redirects to /verify-email when submitting reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.createExchangeAccount.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);
    await waitForLoaded();

    const f = await fillValidForm();
    await userEvent.click(f.submit);

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('redirects to /verify-email when deleting reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.listExchangeAccounts.mockResolvedValue([sampleExchangeAccount()]);
    client.deleteExchangeAccount.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
    await userEvent.click(screen.getByRole('button', { name: 'כן, למחוק' }));

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('redirects to /verify-email when renaming reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.listExchangeAccounts.mockResolvedValue([sampleExchangeAccount()]);
    client.renameExchangeAccount.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'שינוי שם' }));
    const input = screen.getByLabelText('שם חדש לחשבון');
    await userEvent.clear(input);
    await userEvent.type(input, 'שם חדש');
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('deletes an account only after confirming', async () => {
    const client = createFakeBotsClient();
    client.listExchangeAccounts.mockResolvedValue([sampleExchangeAccount({ label: 'לוחיצה' })]);
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
    expect(client.deleteExchangeAccount).not.toHaveBeenCalled();
    // The trigger unmounts; focus lands on the safe choice instead of falling back to <body>.
    expect(screen.getByRole('button', { name: 'ביטול' })).toHaveFocus();

    await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
    expect(screen.getByText('לוחיצה')).toBeInTheDocument();
    expect(client.deleteExchangeAccount).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
    await userEvent.click(screen.getByRole('button', { name: 'כן, למחוק' }));

    await waitFor(() => expect(client.deleteExchangeAccount).toHaveBeenCalledWith('acct-1'));
    expect(screen.queryByText('לוחיצה')).not.toBeInTheDocument();
  });

  it('renames an account only after confirming the new label', async () => {
    const client = createFakeBotsClient();
    client.listExchangeAccounts.mockResolvedValue([
      sampleExchangeAccount({ id: 'acct-1', label: 'שם ישן' }),
    ]);
    client.renameExchangeAccount.mockResolvedValue(
      sampleExchangeAccount({ id: 'acct-1', label: 'שם חדש' }),
    );
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'שינוי שם' }));
    expect(client.renameExchangeAccount).not.toHaveBeenCalled();

    const input = screen.getByLabelText('שם חדש לחשבון');
    expect(input).toHaveFocus();
    await userEvent.clear(input);
    await userEvent.type(input, 'שם חדש');
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    expect(client.renameExchangeAccount).toHaveBeenCalledWith('acct-1', 'שם חדש');
    expect(await screen.findByText('שם חדש')).toBeInTheDocument();
  });

  it('rejects an empty label without calling the API', async () => {
    const client = createFakeBotsClient();
    client.listExchangeAccounts.mockResolvedValue([sampleExchangeAccount({ id: 'acct-1' })]);
    renderPage(client);
    await waitForLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'שינוי שם' }));
    await userEvent.clear(screen.getByLabelText('שם חדש לחשבון'));
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    expect(screen.getByLabelText('שם חדש לחשבון')).toHaveAccessibleDescription(
      'נא להזין שם לחשבון',
    );
    expect(client.renameExchangeAccount).not.toHaveBeenCalled();
  });
});
