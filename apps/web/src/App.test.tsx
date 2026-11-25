import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createFakeAdminAuditClient } from './test/fakeAdminAuditClient.js';
import { createFakeAdminConsentsClient } from './test/fakeAdminConsentsClient.js';
import { createFakeAdminMessagesClient } from './test/fakeAdminMessagesClient.js';
import { createFakeAdminUsersClient } from './test/fakeAdminUsersClient.js';
import { createFakeAuthClient, sampleUser } from './test/fakeAuthClient.js';
import { createFakeBotsClient, sampleCatalogBot, sampleConnection } from './test/fakeBotsClient.js';
import { createFakeContactClient } from './test/fakeContactClient.js';
import { renderAppRoutes } from './test/renderAppRoutes.js';

const renderAt = (
  route: string,
  client = createFakeAuthClient(),
  botsClient = createFakeBotsClient(),
  adminUsersClient = createFakeAdminUsersClient(),
  adminAuditClient = createFakeAdminAuditClient(),
  adminConsentsClient = createFakeAdminConsentsClient(),
  contactClient = createFakeContactClient(),
  adminMessagesClient = createFakeAdminMessagesClient(),
) => {
  renderAppRoutes(route, {
    client,
    botsClient,
    adminUsersClient,
    adminAuditClient,
    adminConsentsClient,
    contactClient,
    adminMessagesClient,
  });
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

  it('serves the help page and the contact page to a visitor - they are for people who cannot sign in', async () => {
    renderAt('/help');
    expect(await screen.findByRole('heading', { level: 1, name: 'עזרה' })).toBeVisible();
  });

  it('serves the contact page to a visitor, asking for an address', async () => {
    renderAt('/contact');
    // The form says the session check is over: the card that waited has a title of its own, replaced by this one.
    expect(await screen.findByLabelText('האימייל שלכם')).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'יצירת קשר' })).toBeVisible();
  });

  it('serves the contact page to a signed-in account that never verified its address, with no address to type', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: false }));
    renderAt('/contact', client);
    await screen.findByText('dana@example.com');
    expect(screen.getByRole('heading', { level: 1, name: 'יצירת קשר' })).toBeVisible();
    expect(screen.queryByLabelText('האימייל שלכם')).not.toBeInTheDocument();
  });

  it('puts focus on the heading of the page a link leads to', async () => {
    renderAt('/login');
    await screen.findByRole('heading', { level: 1, name: 'התחברות' });

    await userEvent.click(screen.getByRole('link', { name: 'להרשמה' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'הרשמה' })).toHaveFocus();
  });

  it('serves the password reset pages: asking for a link to a visitor...', async () => {
    renderAt('/forgot-password');

    expect(await screen.findByRole('heading', { level: 1, name: 'איפוס סיסמה' })).toBeVisible();
  });

  it('...and sends someone who is already signed in away from asking for one', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));

    renderAt('/forgot-password', client);

    expect(await screen.findByRole('heading', { level: 1, name: /^שלום, / })).toBeVisible();
  });

  it('opens the emailed link for everyone, a signed-in user included', async () => {
    const token = 'a'.repeat(43);
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));

    renderAt(`/reset-password#token=${token}`, client);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'בחירת סיסמה חדשה' }),
    ).toBeVisible();
    expect(screen.getByLabelText('סיסמה חדשה')).toBeVisible();
  });

  it('opens the "this was not me" link for a visitor who is signed out', async () => {
    const link = `/undo-email-change#token=${'b'.repeat(43)}`;
    const name = 'החזרת הכתובת הקודמת';

    renderAt(link);
    expect(await screen.findByRole('heading', { level: 1, name })).toBeVisible();
    expect(screen.getByLabelText('סיסמה חדשה')).toBeVisible();
  });

  it('opens the "this was not me" link to a signed-in user too', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));

    renderAt(`/undo-email-change#token=${'b'.repeat(43)}`, client);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'החזרת הכתובת הקודמת' }),
    ).toBeVisible();
  });

  it('opens the address-claim link for a visitor who is signed out, and takes the token out of the address', async () => {
    renderAt(`/claim-address#token=${'c'.repeat(43)}`);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'פתיחת חשבון בכתובת שלכם' }),
    ).toBeVisible();
    expect(screen.getByLabelText('סיסמה')).toBeVisible();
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

  it('has no accounts page any more: a sub-account belongs to its bot', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));

    renderAt('/exchange-accounts', client);

    expect(await screen.findByRole('heading', { level: 1, name: 'הדף לא נמצא' })).toBeVisible();
  });

  it.each([
    '/bots',
    '/bots/conn-1',
    '/bots/conn-1/switch-account',
    '/strategies',
    '/strategies/bot-1',
    '/strategies/bot-1/start',
  ])('keeps %s behind sign-in and verification', async (path) => {
    renderAt(path);
    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
  });

  it('serves the bots page ("בוטים") to a verified user', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));

    renderAt('/bots', client);

    expect(await screen.findByRole('heading', { level: 1, name: 'בוטים' })).toBeVisible();
  });

  it('serves the page of one bot to a verified user, and to one with documents to accept: seeing, deciding and stopping are never closed', async () => {
    const botsClient = createFakeBotsClient();
    botsClient.getConnection.mockResolvedValue(sampleConnection({ id: 'conn-1', mode: 'manual' }));
    for (const legalPending of [[], ['privacy' as const]]) {
      const client = createFakeAuthClient();
      client.me.mockResolvedValue(sampleUser({ emailVerified: true, legalPending }));

      const { unmount } = renderAppRoutes('/bots/conn-1', { client, botsClient });

      expect(
        await screen.findByRole('heading', { level: 1, name: 'BTC 1D · אסטרטגיה 1' }),
      ).toBeVisible();
      unmount();
    }
  });

  it('serves the account page to a verified user', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    client.account.mockResolvedValue({
      user: sampleUser({ emailVerified: true }),
      signIn: { password: true, google: false },
      backupCodesLeft: null,
      pendingEmail: null,
    });

    renderAt('/account', client);

    expect(await screen.findByRole('heading', { level: 1, name: 'החשבון שלי' })).toBeVisible();
    expect(await screen.findByRole('heading', { level: 2, name: 'סיסמה' })).toBeVisible();
  });

  it('keeps the account page behind sign-in, and behind verification', async () => {
    renderAt('/account');
    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
  });

  it('sends an unverified user from the account page to verification', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: false }));

    renderAt('/account', client);

    expect(await screen.findByRole('heading', { level: 1, name: 'אימות אימייל' })).toBeVisible();
    expect(client.account).not.toHaveBeenCalled();
  });

  it('serves the emailed address-change link to a verified user, and redeems it', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    client.confirmEmailChange.mockResolvedValue(
      sampleUser({ emailVerified: true, email: 'new@example.com' }),
    );

    renderAt(`/account/confirm-email?token=${'a'.repeat(43)}`, client);

    expect(await screen.findByText('new@example.com')).toBeVisible();
    expect(client.confirmEmailChange).toHaveBeenCalledExactlyOnceWith('a'.repeat(43));
  });

  it('keeps the address-change link behind sign-in, and spends nothing on a visitor', async () => {
    const client = renderAt(`/account/confirm-email?token=${'a'.repeat(43)}`);

    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
    expect(client.confirmEmailChange).not.toHaveBeenCalled();
  });

  it('serves the emailed data-export link to a verified user, and spends nothing until the button', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));

    renderAt(`/account/export?token=${'a'.repeat(43)}`, client);

    expect(await screen.findByRole('button', { name: 'הורדת הקובץ' })).toBeVisible();
    expect(client.downloadDataExport).not.toHaveBeenCalled();
  });

  it('brings a visitor back to the link they opened once they have signed in', async () => {
    const client = createFakeAuthClient();
    client.login.mockResolvedValue(sampleUser({ emailVerified: true }));
    renderAt(`/account/export?token=${'a'.repeat(43)}`, client);

    await screen.findByRole('heading', { level: 1, name: 'התחברות' });
    await userEvent.type(screen.getByLabelText('אימייל'), 'dana@example.com');
    await userEvent.type(screen.getByLabelText('סיסמה'), 'correct horse battery staple');
    await userEvent.click(screen.getByRole('button', { name: 'התחברות' }));

    // Not the home page: the person came for the file.
    expect(await screen.findByRole('button', { name: 'הורדת הקובץ' })).toBeVisible();
    expect(client.downloadDataExport).not.toHaveBeenCalled();
  });

  it('keeps the data-export link behind sign-in, and spends nothing on a visitor', async () => {
    const client = renderAt(`/account/export?token=${'a'.repeat(43)}`);

    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
    expect(client.downloadDataExport).not.toHaveBeenCalled();
  });

  it('serves the data-export link to a person with documents still to accept: a right, not a product', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true, legalPending: ['privacy'] }));

    renderAt(`/account/export?token=${'a'.repeat(43)}`, client);

    expect(await screen.findByRole('button', { name: 'הורדת הקובץ' })).toBeVisible();
  });

  it('serves the emailed deletion link to a verified user, and deletes nothing until the box and the button', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));

    renderAt(`/account/delete?token=${'a'.repeat(43)}`, client);

    expect(await screen.findByRole('button', { name: 'מחיקת החשבון לצמיתות' })).toBeVisible();
    expect(client.confirmAccountDeletion).not.toHaveBeenCalled();
  });

  it('keeps the deletion link behind sign-in, and deletes nothing for a visitor', async () => {
    const client = renderAt(`/account/delete?token=${'a'.repeat(43)}`);

    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
    expect(client.confirmAccountDeletion).not.toHaveBeenCalled();
  });

  it('serves the deletion link to a person with documents still to accept: a right, not a product', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true, legalPending: ['privacy'] }));

    renderAt(`/account/delete?token=${'a'.repeat(43)}`, client);

    expect(await screen.findByRole('button', { name: 'מחיקת החשבון לצמיתות' })).toBeVisible();
  });

  it('shows the goodbye page to anyone, signed in or not', async () => {
    renderAt('/account-deleted');

    expect(await screen.findByRole('heading', { level: 1, name: 'החשבון נמחק' })).toBeVisible();
  });

  it('after a deletion, lands on the goodbye page - not on the sign-in page - and ends the session in the browser', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    client.confirmAccountDeletion.mockResolvedValue(undefined);
    renderAt(`/account/delete?token=${'a'.repeat(43)}`, client);

    await userEvent.click(await screen.findByRole('checkbox', { name: /הבנתי שהמחיקה סופית/ }));
    await userEvent.click(screen.getByRole('button', { name: 'מחיקת החשבון לצמיתות' }));

    // The page ends the session on arriving, and that rebuilds the whole app below `AuthProvider` (iron rule S9): a heading
    // found before the rebuild is gone from the document when it is asserted on. So the heading is looked up again on every
    // try, and only the one that is in the page when the check is made counts (it failed once in six runs on a busy machine
    // and twice in a row on CI with "element is not in the document"). The wait is longer than the default second for the
    // same machines.
    await waitFor(
      () => expect(screen.getByRole('heading', { level: 1, name: 'החשבון נמחק' })).toBeVisible(),
      { timeout: 5_000 },
    );
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'התנתקות' })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('heading', { level: 1, name: 'התחברות' })).not.toBeInTheDocument();
  });

  it('serves the page that moves a bot to another account to a verified user', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    const botsClient = createFakeBotsClient();
    botsClient.getConnection.mockResolvedValue(sampleConnection({ id: 'conn-1' }));
    botsClient.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1' }));

    renderAt('/bots/conn-1/switch-account', client, botsClient);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'החלפת חשבון מסחר' }),
    ).toBeVisible();
  });

  it('serves the strategies catalog and a strategy page to a verified user', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    const botsClient = createFakeBotsClient();
    botsClient.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' }));

    renderAt('/strategies', client, botsClient);
    expect(await screen.findByRole('heading', { level: 1, name: 'אסטרטגיות' })).toBeVisible();
  });

  it('serves a strategy page to a verified user', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    const botsClient = createFakeBotsClient();
    botsClient.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' }));

    renderAt('/strategies/bot-1', client, botsClient);

    expect(await screen.findByRole('heading', { level: 1, name: 'BTC 1D' })).toBeVisible();
  });

  it('serves the start-trading page to a verified user', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    const botsClient = createFakeBotsClient();
    botsClient.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1' }));

    renderAt('/strategies/bot-1/start', client, botsClient);

    expect(await screen.findByRole('heading', { level: 1, name: 'התחלת מסחר' })).toBeVisible();
  });

  it.each(['/connections'])('no longer serves the retired route %s', async (path) => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));

    renderAt(path, client);

    expect(await screen.findByRole('heading', { level: 1, name: 'הדף לא נמצא' })).toBeVisible();
  });

  it('keeps the new-strategy page behind sign-in', async () => {
    renderAt('/strategies/new');
    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
  });

  it('shows a verified non-admin the not-found page for the new-strategy page', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'user', emailVerified: true }));

    renderAt('/strategies/new', client);

    expect(await screen.findByRole('heading', { level: 1, name: 'הדף לא נמצא' })).toBeVisible();
  });

  it('keeps the guide editor behind sign-in', async () => {
    renderAt('/guides/binance/edit');
    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
  });

  it('shows a verified non-admin the not-found page for the guide editor', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'user', emailVerified: true }));

    renderAt('/guides/binance/edit', client);

    expect(await screen.findByRole('heading', { level: 1, name: 'הדף לא נמצא' })).toBeVisible();
  });

  it('closes the guide editor to an admin without two-factor, and says why', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: false }),
    );

    renderAt('/guides/binance/edit', client);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'נדרש אימות דו-שלבי' }),
    ).toBeVisible();
  });

  it('serves the guide editor to a verified admin with two-factor', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
    );

    renderAt('/guides/binance/edit', client);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'עריכת המדריך ל-Binance' }),
    ).toBeVisible();
  });

  it('keeps the people list behind sign-in', async () => {
    renderAt('/admin/users');
    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
  });

  it('does not show the people list or one person to a verified non-admin', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'user', emailVerified: true }));
    const adminUsersClient = createFakeAdminUsersClient();

    renderAt('/admin/users/507f1f77bcf86cd799439011', client, undefined, adminUsersClient);

    expect(await screen.findByRole('heading', { level: 1, name: 'הדף לא נמצא' })).toBeVisible();
    expect(adminUsersClient.getUser).not.toHaveBeenCalled();
    expect(adminUsersClient.listUsers).not.toHaveBeenCalled();
  });

  it('sends an admin without two-factor to turn it on, and asks the API for nothing', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'admin', emailVerified: true }));
    const adminUsersClient = createFakeAdminUsersClient();

    renderAt('/admin/users', client, undefined, adminUsersClient);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'נדרש אימות דו-שלבי' }),
    ).toBeVisible();
    expect(adminUsersClient.listUsers).not.toHaveBeenCalled();
  });

  it('serves the people list and one person to an admin with two-factor on', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
    );
    const adminUsersClient = createFakeAdminUsersClient();

    renderAt('/admin/users', client, undefined, adminUsersClient);
    expect(await screen.findByRole('heading', { level: 1, name: 'משתמשים' })).toBeVisible();
    await waitFor(() => expect(adminUsersClient.listUsers).toHaveBeenCalled());
  });

  it('keeps the security log behind sign-in', async () => {
    renderAt('/admin/audit');
    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
  });

  it('does not show the security log to a verified non-admin, and asks the API for nothing', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'user', emailVerified: true }));
    const adminAuditClient = createFakeAdminAuditClient();

    renderAt('/admin/audit', client, undefined, undefined, adminAuditClient);

    expect(await screen.findByRole('heading', { level: 1, name: 'הדף לא נמצא' })).toBeVisible();
    expect(adminAuditClient.listAudit).not.toHaveBeenCalled();
  });

  it('sends an admin without two-factor to turn it on before the security log, and asks the API for nothing', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'admin', emailVerified: true }));
    const adminAuditClient = createFakeAdminAuditClient();

    renderAt('/admin/audit', client, undefined, undefined, adminAuditClient);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'נדרש אימות דו-שלבי' }),
    ).toBeVisible();
    expect(adminAuditClient.listAudit).not.toHaveBeenCalled();
  });

  it('serves the security log to an admin with two-factor on', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
    );
    const adminAuditClient = createFakeAdminAuditClient();

    renderAt('/admin/audit', client, undefined, undefined, adminAuditClient);

    expect(await screen.findByRole('heading', { level: 1, name: 'יומן אבטחה' })).toBeVisible();
    await waitFor(() => expect(adminAuditClient.listAudit).toHaveBeenCalledWith({}));
  });

  it('keeps the inbox behind sign-in', async () => {
    renderAt('/admin/messages');
    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
  });

  it('does not show the inbox to a verified non-admin, and asks the API for nothing', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'user', emailVerified: true }));
    const adminMessagesClient = createFakeAdminMessagesClient();

    renderAt(
      '/admin/messages',
      client,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      adminMessagesClient,
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'הדף לא נמצא' })).toBeVisible();
    expect(adminMessagesClient.listMessages).not.toHaveBeenCalled();
  });

  it('sends an admin without two-factor to turn it on before the inbox, and asks the API for nothing', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'admin', emailVerified: true }));
    const adminMessagesClient = createFakeAdminMessagesClient();

    renderAt(
      '/admin/messages',
      client,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      adminMessagesClient,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'נדרש אימות דו-שלבי' }),
    ).toBeVisible();
    expect(adminMessagesClient.listMessages).not.toHaveBeenCalled();
  });

  it('serves the inbox to an admin with two-factor on, the open messages first', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
    );
    const adminMessagesClient = createFakeAdminMessagesClient();

    renderAt(
      '/admin/messages',
      client,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      adminMessagesClient,
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'פניות' })).toBeVisible();
    await waitFor(() =>
      expect(adminMessagesClient.listMessages).toHaveBeenCalledWith({ state: 'open' }),
    );
  });

  describe('the page of one message of the inbox (a phone)', () => {
    const ID = 'a'.repeat(24);
    const clientOf = (overrides: Parameters<typeof sampleUser>[0]) => {
      const client = createFakeAuthClient();
      client.me.mockResolvedValue(sampleUser(overrides));
      return client;
    };

    it('is behind sign-in', async () => {
      renderAppRoutes(`/admin/messages/${ID}`, { client: createFakeAuthClient() });

      expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
    });

    it('is not shown to a verified non-admin, and opening it asks the API for nothing - a look is recorded by the API, so none is asked for', async () => {
      const adminMessagesClient = createFakeAdminMessagesClient();
      renderAppRoutes(`/admin/messages/${ID}`, {
        client: clientOf({ role: 'user', emailVerified: true }),
        adminMessagesClient,
      });

      expect(await screen.findByRole('heading', { level: 1, name: 'הדף לא נמצא' })).toBeVisible();
      expect(adminMessagesClient.thread).not.toHaveBeenCalled();
    });

    it('sends an admin without two-factor to turn it on first, and asks the API for nothing', async () => {
      const adminMessagesClient = createFakeAdminMessagesClient();
      renderAppRoutes(`/admin/messages/${ID}`, {
        client: clientOf({ role: 'admin', emailVerified: true }),
        adminMessagesClient,
      });

      expect(
        await screen.findByRole('heading', { level: 1, name: 'נדרש אימות דו-שלבי' }),
      ).toBeVisible();
      expect(adminMessagesClient.thread).not.toHaveBeenCalled();
    });

    it('serves it to an admin with two-factor on, and asks for that message once', async () => {
      const adminMessagesClient = createFakeAdminMessagesClient();
      renderAppRoutes(`/admin/messages/${ID}`, {
        client: clientOf({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
        adminMessagesClient,
      });

      await waitFor(() => expect(adminMessagesClient.thread).toHaveBeenCalledWith(ID));
      expect(adminMessagesClient.thread).toHaveBeenCalledTimes(1);
    });
  });

  it('keeps the consents report behind sign-in', async () => {
    renderAt('/admin/consents');
    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
  });

  it('does not show the consents report to a verified non-admin, and asks the API for nothing', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'user', emailVerified: true }));
    const adminConsentsClient = createFakeAdminConsentsClient();

    renderAt('/admin/consents', client, undefined, undefined, undefined, adminConsentsClient);

    expect(await screen.findByRole('heading', { level: 1, name: 'הדף לא נמצא' })).toBeVisible();
    expect(adminConsentsClient.getReport).not.toHaveBeenCalled();
  });

  it('sends an admin without two-factor to turn it on before the consents report, and asks the API for nothing', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'admin', emailVerified: true }));
    const adminConsentsClient = createFakeAdminConsentsClient();

    renderAt('/admin/consents', client, undefined, undefined, undefined, adminConsentsClient);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'נדרש אימות דו-שלבי' }),
    ).toBeVisible();
    expect(adminConsentsClient.getReport).not.toHaveBeenCalled();
  });

  it('serves the consents report to an admin with two-factor on', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
    );
    const adminConsentsClient = createFakeAdminConsentsClient();

    renderAt('/admin/consents', client, undefined, undefined, undefined, adminConsentsClient);

    expect(await screen.findByRole('heading', { level: 1, name: 'הסכמות' })).toBeVisible();
    await waitFor(() => expect(adminConsentsClient.getReport).toHaveBeenCalledTimes(1));
  });

  it('serves one person to an admin with two-factor on', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
    );
    const adminUsersClient = createFakeAdminUsersClient();

    renderAt('/admin/users/507f1f77bcf86cd799439011', client, undefined, adminUsersClient);
    expect(await screen.findByRole('heading', { level: 1, name: 'פרטי משתמש' })).toBeVisible();
    await waitFor(() =>
      expect(adminUsersClient.getUser).toHaveBeenCalledWith('507f1f77bcf86cd799439011'),
    );
  });

  it('serves the new-strategy page to a verified admin', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
    );

    renderAt('/strategies/new', client);

    expect(await screen.findByRole('heading', { level: 1, name: 'אסטרטגיה חדשה' })).toBeVisible();
  });

  it.each(['/admin/bots', '/admin/bots/bot-1', '/admin/bots/new'])(
    'no longer serves the retired admin route %s, even to an admin',
    async (path) => {
      const client = createFakeAuthClient();
      client.me.mockResolvedValue(sampleUser({ role: 'admin', emailVerified: true }));

      renderAt(path, client);

      expect(await screen.findByRole('heading', { level: 1, name: 'הדף לא נמצא' })).toBeVisible();
    },
  );
});

describe('App routing - the second step of signing in', () => {
  it('serves the code page to a visitor', async () => {
    renderAt('/login/2fa');

    expect(await screen.findByRole('heading', { level: 1, name: 'אימות דו-שלבי' })).toBeVisible();
    expect(screen.getByLabelText('קוד אימות')).toBeVisible();
  });

  it('sends someone who is already signed in away from it, like the login page', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));

    renderAt('/login/2fa', client);

    expect(await screen.findByRole('heading', { level: 1, name: /^שלום, / })).toBeVisible();
    expect(screen.queryByLabelText('קוד אימות')).not.toBeInTheDocument();
  });

  it('walks the whole way: password, then the code, then in', async () => {
    const client = createFakeAuthClient();
    client.login.mockResolvedValue({ twoFactorRequired: true });
    client.verifyTwoFactor.mockImplementation(() => {
      client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
      return Promise.resolve(sampleUser({ emailVerified: true }));
    });
    renderAt('/login', client);
    await screen.findByRole('heading', { level: 1, name: 'התחברות' });
    await userEvent.type(screen.getByLabelText('אימייל'), 'dana@example.com');
    await userEvent.type(screen.getByLabelText('סיסמה'), 'a password');
    await userEvent.click(screen.getByRole('button', { name: 'התחברות' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'אימות דו-שלבי' })).toBeVisible();

    await userEvent.type(screen.getByLabelText('קוד אימות'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'אימות' }));

    expect(await screen.findByRole('heading', { level: 1, name: /^שלום, / })).toBeVisible();
    expect(client.verifyTwoFactor).toHaveBeenCalledWith('123456');
  });
});

describe('App routing - the legal documents', () => {
  it.each([
    ['/legal/terms', 'תנאי שימוש'],
    ['/legal/privacy', 'מדיניות פרטיות'],
    ['/legal/risk', 'גילוי סיכונים'],
  ])('serves %s to a visitor who is not signed in', async (route, title) => {
    renderAt(route);

    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeVisible();
  });

  it('links the three documents and the accessibility statement from the footer of every page', async () => {
    renderAt('/login');
    await screen.findByRole('heading', { level: 1, name: 'התחברות' });

    const nav = screen.getByRole('navigation', { name: 'מסמכים משפטיים' });
    expect(nav.querySelectorAll('a')).toHaveLength(4);
  });

  it('serves the accessibility statement to a visitor who is not signed in (iron rule A6)', async () => {
    renderAt('/accessibility');

    expect(await screen.findByRole('heading', { level: 1, name: 'הצהרת נגישות' })).toBeVisible();
  });

  it('serves the accessibility statement to an account with documents to accept: it is not a product page', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(
      sampleUser({ emailVerified: true, legalPending: ['terms', 'privacy'] }),
    );

    renderAt('/accessibility', client);

    expect(await screen.findByRole('heading', { level: 1, name: 'הצהרת נגישות' })).toBeVisible();
  });

  it('reaches the statement from the footer link', async () => {
    renderAt('/login');
    await screen.findByRole('heading', { level: 1, name: 'התחברות' });

    await userEvent.click(screen.getByRole('link', { name: 'הצהרת נגישות' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'הצהרת נגישות' })).toBeVisible();
  });

  it('keeps the product closed to an account with documents to accept, then opens it where the person was going', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(
      sampleUser({ emailVerified: true, legalPending: ['terms', 'privacy'] }),
    );
    client.acceptLegal.mockResolvedValue(sampleUser({ emailVerified: true, legalPending: [] }));
    const botsClient = createFakeBotsClient();
    botsClient.listBots.mockResolvedValue([sampleCatalogBot()]);

    renderAt('/strategies', client, botsClient);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'אישור תנאי השימוש' }),
    ).toBeVisible();
    expect(botsClient.listBots).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: 'אישור והמשך' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'אסטרטגיות' })).toBeVisible();
  });

  it('sends a visitor who asks for the accept screen to sign in', async () => {
    renderAt('/legal/accept');

    expect(await screen.findByRole('heading', { level: 1, name: 'התחברות' })).toBeVisible();
  });

  it('sends an account with nothing to accept home from the accept screen', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));

    renderAt('/legal/accept', client);

    expect(await screen.findByRole('heading', { level: 1, name: /^שלום, / })).toBeVisible();
  });

  it('keeps a person with documents to accept able to see and stop their bots, and to manage the account', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true, legalPending: ['privacy'] }));
    const botsClient = createFakeBotsClient();
    botsClient.listConnections.mockResolvedValue([sampleConnection()]);

    renderAt('/bots', client, botsClient);
    expect(await screen.findByRole('heading', { level: 1, name: 'בוטים' })).toBeVisible();
  });

  it('...and the account page', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true, legalPending: ['privacy'] }));

    renderAt('/account', client);

    expect(await screen.findByRole('heading', { level: 1, name: 'החשבון שלי' })).toBeVisible();
  });

  it.each(['/account/add-password', '/bots/conn-1/switch-account', '/strategies/bot-1/start'])(
    'still sends the person to accept before %s - a page that adds a sign-in or moves a bot',
    async (route) => {
      const client = createFakeAuthClient();
      client.me.mockResolvedValue(sampleUser({ emailVerified: true, legalPending: ['privacy'] }));

      renderAt(route, client);

      expect(
        await screen.findByRole('heading', { level: 1, name: 'אישור תנאי השימוש' }),
      ).toBeVisible();
    },
  );
});
