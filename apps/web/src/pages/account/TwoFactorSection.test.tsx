import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError } from '../../api/authClient.js';
import type { AccountSummary, User } from '../../api/authClient.js';
import { expectFieldLocked, expectUnavailable } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { AccountPage } from './AccountPage.js';

const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const OTPAUTH = `otpauth://totp/Automatic%20Trading:dana%40example.com?secret=${SECRET}&issuer=Automatic+Trading`;
const PASSWORD = 'correct horse battery staple';
const CODES = Array.from({ length: 10 }, (_, i) => `abcd${i}-fghj${i}`);

const announcement = () => document.querySelector('.sr-only[aria-live]');
const inPage = () => within(screen.getByRole('main'));
const section = () => screen.getByRole('region', { name: 'אימות דו-שלבי' });
const inSection = () => within(section());

const admin = (overrides: Partial<User> = {}) =>
  sampleUser({ emailVerified: true, role: 'admin', ...overrides });

const renderPage = ({
  user = admin(),
  password = true,
  configure = () => {},
}: {
  user?: User;
  password?: boolean;
  configure?: (client: ReturnType<typeof createFakeAuthClient>) => void;
} = {}) => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(user);
  const summary: AccountSummary = {
    user,
    signIn: { password, google: !password },
    backupCodesLeft: user.twoFactorEnabled ? 7 : null,
    pendingEmail: null,
  };
  client.account.mockResolvedValue(summary);
  client.startTwoFactorSetup.mockResolvedValue({ secret: SECRET, otpauthUrl: OTPAUTH });
  client.enableTwoFactor.mockResolvedValue({
    user: { ...user, twoFactorEnabled: true },
    backupCodes: CODES,
  });
  client.regenerateBackupCodes.mockResolvedValue(CODES);
  client.disableTwoFactor.mockResolvedValue({ ...user, twoFactorEnabled: false });
  configure(client);
  renderApp(
    <Routes>
      <Route path="/account" element={<AccountPage />} />
    </Routes>,
    { route: '/account?tab=security', client },
  );
  return client;
};

const ready = async (options?: Parameters<typeof renderPage>[0]) => {
  const client = renderPage(options);
  await screen.findByRole('heading', { level: 2, name: 'אימות דו-שלבי' });
  return client;
};

const paste = async (label: string, text: string) => {
  await userEvent.click(inSection().getByLabelText(label));
  await userEvent.paste(text);
};

/** Through the password step, onto the screen with the secret. */
const toTheSecret = async (client?: ReturnType<typeof createFakeAuthClient>) => {
  const page = client ?? (await ready());
  await userEvent.click(screen.getByRole('button', { name: 'הפעלת אימות דו-שלבי' }));
  await paste('סיסמה נוכחית', PASSWORD);
  await userEvent.click(inSection().getByRole('button', { name: 'המשך' }));
  await inSection().findByText('מפתח להזנה ידנית');
  return page;
};

describe('TwoFactorSection - who sees it', () => {
  it('an admin sees it, with the way to turn it on', async () => {
    await ready();

    expect(section()).toBeInTheDocument();
    expect(inSection().getByRole('button', { name: 'הפעלת אימות דו-שלבי' })).toBeInTheDocument();
    expect(inSection().getByText(/כמנהלים, אי אפשר להשתמש בפעולות ניהול בלעדיו/)).toBeVisible();
  });

  it('is open to a regular user too, without the admin warning', async () => {
    await ready({ user: sampleUser({ emailVerified: true }) });

    expect(inSection().getByRole('button', { name: 'הפעלת אימות דו-שלבי' })).toBeInTheDocument();
    expect(inSection().queryByText(/כמנהלים/)).not.toBeInTheDocument();
    expect(inSection().getByText(/עשרה קודי גיבוי/)).toBeVisible();
  });

  it('still shows it to an account that has it on and is no longer an admin: it must be able to turn it off', async () => {
    await ready({
      user: sampleUser({ emailVerified: true, role: 'user', twoFactorEnabled: true }),
    });

    expect(inSection().getByRole('button', { name: 'כיבוי האימות הדו-שלבי' })).toBeInTheDocument();
  });

  it('explains to an account without a password that it needs one first, and offers no button', async () => {
    await ready({ password: false });

    expect(inSection().getByText(/ההפעלה דורשת סיסמה/)).toBeVisible();
    // The way out is the password card, not a dead end.
    expect(
      inSection().getByText(/הוסיפו קודם סיסמה בכרטיס "סיסמה" שבלשונית "פרטים וסיסמה"/),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'הפעלת אימות דו-שלבי' })).not.toBeInTheDocument();
  });
});

describe('TwoFactorSection - turning it on', () => {
  it('asks for the password first, and starts nothing without it', async () => {
    const client = await ready();
    await userEvent.click(screen.getByRole('button', { name: 'הפעלת אימות דו-שלבי' }));

    expect(inSection().getByLabelText('סיסמה נוכחית')).toHaveFocus();
    expect(inSection().getByLabelText('סיסמה נוכחית')).toHaveAttribute(
      'autocomplete',
      'current-password',
    );
    await userEvent.click(inSection().getByRole('button', { name: 'המשך' }));

    expect(client.startTwoFactorSetup).not.toHaveBeenCalled();
    expect(inSection().getByLabelText('סיסמה נוכחית')).toHaveAccessibleDescription(
      'נא להזין סיסמה',
    );
    expect(inSection().getByLabelText('סיסמה נוכחית')).toHaveFocus();
  });

  it('says a wrong password is wrong, on the password field', async () => {
    const client = await ready({
      configure: (c) =>
        c.startTwoFactorSetup.mockRejectedValue(new ApiError(400, 'INCORRECT_PASSWORD', 'x')),
    });
    await userEvent.click(screen.getByRole('button', { name: 'הפעלת אימות דו-שלבי' }));
    await paste('סיסמה נוכחית', 'not the password');
    await userEvent.click(inSection().getByRole('button', { name: 'המשך' }));

    expect(await inSection().findByText('הסיסמה הנוכחית שגויה')).toBeInTheDocument();
    expect(inSection().getByLabelText('סיסמה נוכחית')).toBeInvalid();
    expect(inSection().getByLabelText('סיסמה נוכחית')).toHaveFocus();
    expect(client.startTwoFactorSetup).toHaveBeenCalledWith('not the password');
    expect(inSection().queryByText('מפתח להזנה ידנית')).not.toBeInTheDocument();
  });

  it('shows the QR code, the key to type, and a link for the phone itself', async () => {
    const client = await toTheSecret();

    expect(client.startTwoFactorSetup).toHaveBeenCalledExactlyOnceWith(PASSWORD);
    // The steps take the focus, so a screen reader starts reading them.
    expect(inSection().getByRole('list')).toHaveFocus();
    expect(
      inSection().getByRole('img', { name: 'קוד QR להוספת החשבון לאפליקציית האימות' }),
    ).toBeInTheDocument();
    // In groups of four, left to right; the copy button copies it whole.
    expect(inSection().getByText('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP')).toHaveAttribute(
      'dir',
      'ltr',
    );
    // The key and its copy button are one named group (a `code` element cannot be named itself).
    const key = inSection().getByRole('group', { name: 'מפתח להזנה ידנית' });
    expect(within(key).getByText('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP')).toBeInTheDocument();
    expect(within(key).getByRole('button', { name: 'העתקה' })).toBeInTheDocument();
    expect(inSection().getByRole('link', { name: 'פתיחה באפליקציה במכשיר הזה' })).toHaveAttribute(
      'href',
      OTPAUTH,
    );
    // The password is not kept once it has been used.
    expect(inSection().queryByLabelText('סיסמה נוכחית')).not.toBeInTheDocument();
    expect(inSection().getByLabelText('קוד אימות')).toHaveAttribute(
      'autocomplete',
      'one-time-code',
    );
  });

  it('turns it on with the first code, says what else happened, and flips to the "on" state', async () => {
    const client = await toTheSecret();

    await paste('קוד אימות', '123 456');
    await userEvent.click(inSection().getByRole('button', { name: 'הפעלה' }));

    expect(client.enableTwoFactor).toHaveBeenCalledExactlyOnceWith('123456');
    expect(await inSection().findByText(/האימות הדו-שלבי הופעל/)).toHaveTextContent(
      'האימות הדו-שלבי הופעל. כל ההתחברויות האחרות נותקו, והדפדפן הזה נשאר מחובר.',
    );
    expect(announcement()).toHaveTextContent('האימות הדו-שלבי הופעל');
    // The ten codes come first, and the card does not go back to its state until they are saved.
    expect(inSection().getByRole('heading', { name: 'קודי הגיבוי שלכם' })).toHaveFocus();
    for (const backup of CODES) expect(inSection().getByText(backup)).toBeInTheDocument();
    expect(inSection().queryByText('פעיל')).not.toBeInTheDocument();
    await userEvent.click(inSection().getByRole('button', { name: 'שמרתי אותם' }));
    expect(inSection().getByText('פעיל')).toBeInTheDocument();
    expect(inSection().getByText('נשארו 10 קודי גיבוי.')).toBeInTheDocument();
    expect(inSection().getByRole('button', { name: 'יצירת סט קודי גיבוי חדש' })).toHaveFocus();
    // The codes are gone from the page once saved.
    for (const backup of CODES) expect(document.body.textContent).not.toContain(backup);
    // The secret is gone from the page.
    expect(document.body.textContent).not.toContain('JBSW');
    expect(document.body.innerHTML).not.toContain(SECRET);
  });

  it('refuses to send a code that is not six digits', async () => {
    const client = await toTheSecret();

    await paste('קוד אימות', '12');
    await userEvent.click(inSection().getByRole('button', { name: 'הפעלה' }));

    expect(client.enableTwoFactor).not.toHaveBeenCalled();
    expect(inSection().getByLabelText('קוד אימות')).toHaveAccessibleDescription(
      'הקוד הוא בן 6 ספרות',
    );
    expect(inSection().getByLabelText('קוד אימות')).toHaveFocus();
  });

  it('says a wrong code is wrong and keeps the secret on screen for another try', async () => {
    const client = await toTheSecret();
    client.enableTwoFactor.mockRejectedValueOnce(new ApiError(400, 'INVALID_TWO_FACTOR_CODE', 'x'));

    await paste('קוד אימות', '123456');
    await userEvent.click(inSection().getByRole('button', { name: 'הפעלה' }));

    expect(await inSection().findByText(/הקוד שגוי או שכבר שומש/)).toBeInTheDocument();
    expect(inSection().getByLabelText('קוד אימות')).toBeInvalid();
    expect(inSection().getByText('מפתח להזנה ידנית')).toBeInTheDocument();
  });

  it('starts again from the password when the setup has run out', async () => {
    const client = await toTheSecret();
    client.enableTwoFactor.mockRejectedValueOnce(
      new ApiError(409, 'TWO_FACTOR_SETUP_EXPIRED', 'x'),
    );

    await paste('קוד אימות', '123456');
    await userEvent.click(inSection().getByRole('button', { name: 'הפעלה' }));

    expect(await inSection().findByRole('alert')).toHaveTextContent('ההגדרה פגה');
    expect(inSection().getByLabelText('סיסמה נוכחית')).toBeInTheDocument();
    expect(inSection().queryByText('מפתח להזנה ידנית')).not.toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain(SECRET);
  });

  it('forgets the secret when cancelled, and puts the focus back on the button that began it', async () => {
    await toTheSecret();

    await userEvent.click(inSection().getByRole('button', { name: 'ביטול' }));

    expect(document.body.innerHTML).not.toContain(SECRET);
    expect(inSection().queryByText('מפתח להזנה ידנית')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'הפעלת אימות דו-שלבי' })).toHaveFocus();
  });

  it('cancels on Escape', async () => {
    await ready();
    await userEvent.click(screen.getByRole('button', { name: 'הפעלת אימות דו-שלבי' }));

    await userEvent.keyboard('{Escape}');

    expect(inSection().queryByLabelText('סיסמה נוכחית')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'הפעלת אימות דו-שלבי' })).toHaveFocus();
  });

  it.each([
    [new ApiError(429, 'ACCOUNT_LOCKED', 'x'), /יותר מדי ניסיונות/],
    [new NetworkError(), /אין חיבור לשרת/],
  ])('shows any other refusal as a message, not on a field', async (failure, message) => {
    await ready({ configure: (c) => c.startTwoFactorSetup.mockRejectedValue(failure) });
    await userEvent.click(screen.getByRole('button', { name: 'הפעלת אימות דו-שלבי' }));
    await paste('סיסמה נוכחית', PASSWORD);

    await userEvent.click(inSection().getByRole('button', { name: 'המשך' }));

    expect(await inSection().findByRole('alert')).toHaveTextContent(message);
    expect(inSection().getByLabelText('סיסמה נוכחית')).not.toBeInvalid();
  });

  it('holds the fields while it works, and asks once', async () => {
    let finish: (() => void) | undefined;
    const client = await ready({
      configure: (c) =>
        c.startTwoFactorSetup.mockReturnValue(
          new Promise((resolve) => {
            finish = () => resolve({ secret: SECRET, otpauthUrl: OTPAUTH });
          }),
        ),
    });
    await userEvent.click(screen.getByRole('button', { name: 'הפעלת אימות דו-שלבי' }));
    await paste('סיסמה נוכחית', PASSWORD);

    await userEvent.click(inSection().getByRole('button', { name: 'המשך' }));
    await userEvent.click(inSection().getByRole('button', { name: 'המשך' }));

    expectFieldLocked(inSection().getByLabelText('סיסמה נוכחית'));
    expectUnavailable(inSection().getByRole('button', { name: 'המשך' }));
    expectUnavailable(inSection().getByRole('button', { name: 'ביטול' }));
    expect(client.startTwoFactorSetup).toHaveBeenCalledTimes(1);

    finish?.();
    await inSection().findByText('מפתח להזנה ידנית');
  });
});

describe('TwoFactorSection - the backup codes', () => {
  const toTheCodes = async () => {
    const client = await toTheSecret();
    await paste('קוד אימות', '123456');
    await userEvent.click(inSection().getByRole('button', { name: 'הפעלה' }));
    await inSection().findByRole('group', { name: 'קודי הגיבוי שלכם' });
    return client;
  };

  it('does not offer a backup code where the first code of a setup is asked', async () => {
    await toTheSecret();

    expect(
      inSection().queryByRole('button', { name: 'אין לך את הטלפון? קוד גיבוי' }),
    ).not.toBeInTheDocument();
  });

  it('lets a regular user turn it on and get the codes', async () => {
    const client = await ready({ user: sampleUser({ emailVerified: true }) });
    await toTheSecret(client);
    await paste('קוד אימות', '123456');
    await userEvent.click(inSection().getByRole('button', { name: 'הפעלה' }));

    expect(await inSection().findByText(CODES[0]!)).toBeInTheDocument();
  });

  it('asks the browser before the tab closes while the codes are on screen, and not after', async () => {
    await toTheCodes();
    const warned = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(warned);
    expect(warned.defaultPrevented).toBe(true);

    await userEvent.click(inSection().getByRole('button', { name: 'שמרתי אותם' }));

    const quiet = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(quiet);
    expect(quiet.defaultPrevented).toBe(false);
  });

  it('copies all ten, one per line', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await toTheCodes();

    await userEvent.click(inSection().getByRole('button', { name: 'העתקה' }));

    expect(writeText).toHaveBeenCalledExactlyOnceWith(CODES.join('\n'));
  });

  it('downloads them as a text file with the codes and nothing about the account', async () => {
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
      blobs.push(blob as Blob);
      return 'blob:codes';
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await toTheCodes();

    await userEvent.click(inSection().getByRole('button', { name: 'הורדה כקובץ' }));

    expect(click).toHaveBeenCalledTimes(1);
    // Released a moment later, once the browser has started the download.
    await vi.waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:codes'), {
      timeout: 2000,
    });
    const text = await blobs[0]!.text();
    for (const backup of CODES) expect(text).toContain(backup);
    expect(text).not.toContain('dana@example.com');
    click.mockRestore();
  });

  it('shows how many are left on the card', async () => {
    await ready({ user: admin({ twoFactorEnabled: true }) });

    expect(inSection().getByText('נשארו 7 קודי גיבוי.')).toBeInTheDocument();
  });

  it('asks for the password and a code for a new set, shows it once, and says the old one is void', async () => {
    const client = await ready({ user: admin({ twoFactorEnabled: true }) });
    await userEvent.click(inSection().getByRole('button', { name: 'יצירת סט קודי גיבוי חדש' }));
    expect(inSection().getByRole('status')).toHaveTextContent(/מבטל את כל הקודים הישנים/);

    await paste('סיסמה נוכחית', PASSWORD);
    await paste('קוד אימות', '123 456');
    await userEvent.click(inSection().getByRole('button', { name: 'יצירת סט חדש' }));

    expect(client.regenerateBackupCodes).toHaveBeenCalledExactlyOnceWith(PASSWORD, '123456');
    expect(await inSection().findByText(CODES[0]!)).toBeInTheDocument();
    expect(announcement()).toHaveTextContent('נוצר סט חדש');
    await userEvent.click(inSection().getByRole('button', { name: 'שמרתי אותם' }));
    expect(inSection().getByText('נשארו 10 קודי גיבוי.')).toBeInTheDocument();
  });

  it('wants both for a new set', async () => {
    const client = await ready({ user: admin({ twoFactorEnabled: true }) });
    await userEvent.click(inSection().getByRole('button', { name: 'יצירת סט קודי גיבוי חדש' }));

    await userEvent.click(inSection().getByRole('button', { name: 'יצירת סט חדש' }));

    expect(client.regenerateBackupCodes).not.toHaveBeenCalled();
    expect(inSection().getByLabelText('סיסמה נוכחית')).toBeInvalid();
    expect(inSection().getByLabelText('קוד אימות')).toBeInvalid();
  });

  it('turns it off with a backup code instead of the app', async () => {
    const client = await ready({ user: admin({ twoFactorEnabled: true }) });
    await userEvent.click(inSection().getByRole('button', { name: 'כיבוי האימות הדו-שלבי' }));
    await userEvent.click(inSection().getByRole('button', { name: 'אין לך את הטלפון? קוד גיבוי' }));

    const field = inSection().getByLabelText('קוד גיבוי');
    expect(field).toHaveFocus();
    expect(field).toHaveAttribute('autocomplete', 'off');
    await paste('סיסמה נוכחית', PASSWORD);
    await paste('קוד גיבוי', 'ABCD0-fghj0');
    await userEvent.click(inSection().getByRole('button', { name: 'כיבוי' }));

    expect(client.disableTwoFactor).toHaveBeenCalledExactlyOnceWith(PASSWORD, 'ABCD0-fghj0');
  });

  it('checks the shape of a backup code before sending it, and a way back to the app code exists', async () => {
    const client = await ready({ user: admin({ twoFactorEnabled: true }) });
    await userEvent.click(inSection().getByRole('button', { name: 'כיבוי האימות הדו-שלבי' }));
    await userEvent.click(inSection().getByRole('button', { name: 'אין לך את הטלפון? קוד גיבוי' }));
    await paste('סיסמה נוכחית', PASSWORD);
    await paste('קוד גיבוי', 'short');

    await userEvent.click(inSection().getByRole('button', { name: 'כיבוי' }));

    expect(client.disableTwoFactor).not.toHaveBeenCalled();
    expect(inSection().getByLabelText('קוד גיבוי')).toHaveAccessibleDescription(/10 תווים/);
    await userEvent.click(inSection().getByRole('button', { name: 'חזרה לקוד מהאפליקציה' }));
    expect(inSection().getByLabelText('קוד אימות')).toHaveValue('');
  });
});

describe('TwoFactorSection - turning it off', () => {
  const protectedAdmin = () => admin({ twoFactorEnabled: true });

  it('says it is on, and warns what turning it off does before asking for anything', async () => {
    await ready({ user: protectedAdmin() });

    expect(inSection().getByText('פעיל')).toBeInTheDocument();
    await userEvent.click(inSection().getByRole('button', { name: 'כיבוי האימות הדו-שלבי' }));

    expect(inSection().getByRole('status')).toHaveTextContent(/פעולות ניהול ייחסמו/);
    expect(inSection().getByLabelText('סיסמה נוכחית')).toHaveFocus();
    expect(inSection().getByLabelText('קוד אימות')).toBeInTheDocument();
  });

  it('turns it off with the password and a code', async () => {
    const client = await ready({ user: protectedAdmin() });
    await userEvent.click(inSection().getByRole('button', { name: 'כיבוי האימות הדו-שלבי' }));

    await paste('סיסמה נוכחית', PASSWORD);
    await paste('קוד אימות', '123 456');
    await userEvent.click(inSection().getByRole('button', { name: 'כיבוי' }));

    expect(client.disableTwoFactor).toHaveBeenCalledExactlyOnceWith(PASSWORD, '123456');
    expect(await inSection().findByText(/האימות הדו-שלבי כובה/)).toHaveTextContent(
      'ופעולות הניהול חסומות עד שתפעילו אותו מחדש.',
    );
    expect(announcement()).toHaveTextContent('האימות הדו-שלבי כובה');
    expect(inSection().getByRole('button', { name: 'הפעלת אימות דו-שלבי' })).toHaveFocus();
  });

  it('wants both, and sends nothing without them', async () => {
    const client = await ready({ user: protectedAdmin() });
    await userEvent.click(inSection().getByRole('button', { name: 'כיבוי האימות הדו-שלבי' }));

    await userEvent.click(inSection().getByRole('button', { name: 'כיבוי' }));

    expect(client.disableTwoFactor).not.toHaveBeenCalled();
    expect(inSection().getByLabelText('סיסמה נוכחית')).toBeInvalid();
    expect(inSection().getByLabelText('קוד אימות')).toBeInvalid();
    expect(inSection().getByLabelText('סיסמה נוכחית')).toHaveFocus();
  });

  it.each([
    ['INCORRECT_PASSWORD', 'סיסמה נוכחית', 'הסיסמה הנוכחית שגויה'],
    ['INVALID_TWO_FACTOR_CODE', 'קוד אימות', /הקוד שגוי או שכבר שומש/],
  ])('puts a %s refusal on the field it belongs to, and stays on', async (code, field, message) => {
    await ready({
      user: protectedAdmin(),
      configure: (c) => c.disableTwoFactor.mockRejectedValue(new ApiError(400, code, 'x')),
    });
    await userEvent.click(inSection().getByRole('button', { name: 'כיבוי האימות הדו-שלבי' }));
    await paste('סיסמה נוכחית', PASSWORD);
    await paste('קוד אימות', '123456');

    await userEvent.click(inSection().getByRole('button', { name: 'כיבוי' }));

    expect(await inSection().findByText(message)).toBeInTheDocument();
    expect(inSection().getByLabelText(field)).toBeInvalid();
    expect(inSection().getByLabelText(field)).toHaveFocus();
    expect(inSection().getByRole('button', { name: 'כיבוי' })).toBeInTheDocument();
  });

  it('cancels, and the account is still protected', async () => {
    const client = await ready({ user: protectedAdmin() });
    await userEvent.click(inSection().getByRole('button', { name: 'כיבוי האימות הדו-שלבי' }));

    await userEvent.click(inSection().getByRole('button', { name: 'ביטול' }));

    expect(client.disableTwoFactor).not.toHaveBeenCalled();
    expect(inSection().getByText('פעיל')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'כיבוי האימות הדו-שלבי' })).toHaveFocus();
  });
});

describe('the password form of an account with two-factor on', () => {
  const NEXT = 'a brand new passphrase 42';
  const protectedUser = () => sampleUser({ emailVerified: true, twoFactorEnabled: true });
  // The password card is on the first tab, and the page opens on the one the address names: step over, as a person would.
  const readyOnDetails = async (options?: Parameters<typeof ready>[0]) => {
    const client = await ready(options);
    await userEvent.click(screen.getByRole('tab', { name: 'פרטים וסיסמה' }));
    return client;
  };
  const passwordForm = () => within(screen.getByRole('region', { name: 'סיסמה' }));

  const fillPassword = async (code?: string) => {
    for (const [label, text] of [
      ['סיסמה נוכחית', PASSWORD],
      ['סיסמה חדשה', NEXT],
      ['אימות סיסמה חדשה', NEXT],
    ] as const) {
      await userEvent.click(passwordForm().getByLabelText(label));
      await userEvent.paste(text);
    }
    if (code !== undefined) {
      await userEvent.click(passwordForm().getByLabelText('קוד אימות'));
      await userEvent.paste(code);
    }
  };
  const submit = () => passwordForm().getByRole('button', { name: 'שינוי סיסמה' });

  it('has no code field for an account without it', async () => {
    await readyOnDetails({ user: sampleUser({ emailVerified: true }) });

    expect(passwordForm().queryByLabelText('קוד אימות')).not.toBeInTheDocument();
  });

  it('asks for the code, and sends it with the passwords', async () => {
    const client = await readyOnDetails({ user: protectedUser() });
    expect(passwordForm().getByLabelText('קוד אימות')).toHaveAccessibleDescription(
      'הקוד שמוצג עכשיו באפליקציית האימות',
    );

    await fillPassword('123 456');
    await userEvent.click(submit());

    expect(client.changePassword).toHaveBeenCalledExactlyOnceWith(PASSWORD, NEXT, '123456');
    await inPage().findByText(/הסיסמה שונתה/);
    expect(passwordForm().getByLabelText('קוד אימות')).toHaveValue('');
  });

  it('does not send without the code', async () => {
    const client = await readyOnDetails({ user: protectedUser() });

    await fillPassword();
    await userEvent.click(submit());

    expect(client.changePassword).not.toHaveBeenCalled();
    expect(passwordForm().getByLabelText('קוד אימות')).toBeInvalid();
    expect(passwordForm().getByLabelText('קוד אימות')).toHaveFocus();
  });

  it('puts a wrong code on the code field, not on the password', async () => {
    await readyOnDetails({
      user: protectedUser(),
      configure: (c) =>
        c.changePassword.mockRejectedValue(new ApiError(400, 'INVALID_TWO_FACTOR_CODE', 'x')),
    });

    await fillPassword('123456');
    await userEvent.click(submit());

    await waitFor(() => expect(passwordForm().getByLabelText('קוד אימות')).toBeInvalid());
    expect(passwordForm().getByLabelText('סיסמה נוכחית')).not.toBeInvalid();
    expect(passwordForm().getByLabelText('קוד אימות')).toHaveFocus();
  });
});
