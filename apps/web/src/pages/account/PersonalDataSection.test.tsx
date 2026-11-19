import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../api/authClient.js';
import type { User } from '../../api/authClient.js';
import { expectFieldLocked, expectUnavailable } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { AccountPage } from './AccountPage.js';

const SENT_TO = 'dana@example.com';

const announcement = () => document.querySelector('.sr-only[aria-live]');
const section = () => screen.getByRole('region', { name: 'המידע שלי' });
const inSection = () => within(section());
const sendButton = (name = 'שליחת קישור להורדת המידע') => inSection().getByRole('button', { name });

const renderPage = ({
  user = sampleUser({ emailVerified: true }),
  configure = () => {},
}: {
  user?: User;
  configure?: (client: ReturnType<typeof createFakeAuthClient>) => void;
} = {}) => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(user);
  client.account.mockResolvedValue({
    user,
    signIn: { password: true, google: false },
    backupCodesLeft: user.twoFactorEnabled ? 7 : null,
    pendingEmail: null,
  });
  client.requestDataExport.mockResolvedValue(SENT_TO);
  configure(client);
  renderApp(
    <Routes>
      <Route path="/account" element={<AccountPage />} />
    </Routes>,
    { route: '/account?tab=data', client },
  );
  return client;
};

const ready = async (options?: Parameters<typeof renderPage>[0]) => {
  const client = renderPage(options);
  await screen.findByRole('heading', { level: 2, name: 'המידע שלי' });
  return client;
};

const withTwoFactor = () => sampleUser({ emailVerified: true, twoFactorEnabled: true });

describe('the personal data section of the account page', () => {
  it('says what the copy holds and what it never does', async () => {
    await ready();

    expect(inSection().getByText(/לא כולל סיסמאות, מפתחות API או סודות/)).toBeInTheDocument();
    expect(inSection().getByText(/חד-פעמי, בתוקף לשעה/)).toBeInTheDocument();
  });

  it('asks for nothing but the click when two-factor is off, and says where the link went', async () => {
    const client = await ready();
    expect(inSection().queryByLabelText('קוד אימות')).not.toBeInTheDocument();

    await userEvent.click(sendButton());

    expect(client.requestDataExport).toHaveBeenCalledExactlyOnceWith();
    expect(await inSection().findByText(SENT_TO)).toBeInTheDocument();
    expect(inSection().getByText(/הקישור פועל פעם אחת/)).toBeInTheDocument();
    expect(announcement()).toHaveTextContent(`נשלח קישור להורדת המידע אל ${SENT_TO}`);
    // The same control now offers to send again.
    expect(sendButton('שליחה מחדש')).toBeInTheDocument();
  });

  it('sends the request once however many times the button is pressed while it is out', async () => {
    let finish: (() => void) | undefined;
    const client = await ready({
      configure: (c) =>
        c.requestDataExport.mockReturnValue(
          new Promise((resolve) => {
            finish = () => resolve(SENT_TO);
          }),
        ),
    });

    const button = sendButton();
    await userEvent.click(button);
    await userEvent.click(button);
    expectUnavailable(button);
    expect(client.requestDataExport).toHaveBeenCalledTimes(1);

    finish?.();
    expect(await inSection().findByText(SENT_TO)).toBeInTheDocument();
  });

  it('says a request that did not go through, and keeps the button for another try', async () => {
    const client = await ready({
      configure: (c) => c.requestDataExport.mockRejectedValueOnce(new NetworkError()),
    });

    await userEvent.click(sendButton());
    expect(await inSection().findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
    expect(inSection().queryByText(SENT_TO)).not.toBeInTheDocument();

    await userEvent.click(sendButton());
    expect(await inSection().findByText(SENT_TO)).toBeInTheDocument();
    expect(client.requestDataExport).toHaveBeenCalledTimes(2);
  });

  it('tells a person who asked twice in a minute to wait', async () => {
    await ready({
      configure: (c) =>
        c.requestDataExport.mockRejectedValue(new ApiError(429, 'DATA_EXPORT_COOLDOWN', 'wait')),
    });

    await userEvent.click(sendButton());

    expect(await inSection().findByRole('alert')).toHaveTextContent(
      'נשלח קישור לפני פחות מדקה. המתינו רגע ונסו שוב',
    );
  });

  it('shows no server text for a refusal it does not know', async () => {
    await ready({
      configure: (c) =>
        c.requestDataExport.mockRejectedValue(new ApiError(500, 'BOOM', 'secret stack')),
    });

    await userEvent.click(sendButton());

    expect(await inSection().findByRole('alert')).toHaveTextContent('משהו השתבש');
    expect(screen.queryByText(/secret stack/)).not.toBeInTheDocument();
  });

  describe('with two-factor on', () => {
    it('asks for the code before it asks the server anything', async () => {
      const client = await ready({ user: withTwoFactor() });

      await userEvent.click(sendButton());

      expect(client.requestDataExport).not.toHaveBeenCalled();
      expect(inSection().getByLabelText('קוד אימות')).toBeInvalid();
      expect(inSection().getByText('נא להזין את הקוד מהאפליקציה')).toBeInTheDocument();
      expect(inSection().getByLabelText('קוד אימות')).toHaveFocus();
    });

    it('sends the code the way it was typed, without its spaces', async () => {
      const client = await ready({ user: withTwoFactor() });

      await userEvent.click(inSection().getByLabelText('קוד אימות'));
      await userEvent.paste('123 456');
      await userEvent.click(sendButton());

      expect(client.requestDataExport).toHaveBeenCalledExactlyOnceWith('123456');
      expect(await inSection().findByText(SENT_TO)).toBeInTheDocument();
      // The code does not stay in the page once it was spent.
      expect(inSection().getByLabelText('קוד אימות')).toHaveValue('');
    });

    it('takes a backup code after the switch', async () => {
      const client = await ready({ user: withTwoFactor() });

      await userEvent.click(
        inSection().getByRole('button', { name: 'אין לך את הטלפון? קוד גיבוי' }),
      );
      await userEvent.click(inSection().getByLabelText('קוד גיבוי'));
      await userEvent.paste('abcde-fghjk');
      await userEvent.click(sendButton());

      expect(client.requestDataExport).toHaveBeenCalledExactlyOnceWith('abcde-fghjk');
    });

    it('puts a wrong code on the field itself', async () => {
      await ready({
        user: withTwoFactor(),
        configure: (c) =>
          c.requestDataExport.mockRejectedValue(
            new ApiError(400, 'INVALID_TWO_FACTOR_CODE', 'bad'),
          ),
      });

      await userEvent.click(inSection().getByLabelText('קוד אימות'));
      await userEvent.paste('000000');
      await userEvent.click(sendButton());

      const field = await inSection().findByLabelText('קוד אימות');
      expect(field).toBeInvalid();
      expect(inSection().getByText(/הקוד שגוי או שכבר שומש/)).toBeInTheDocument();
      expect(field).toHaveFocus();
    });

    it('asks for the next code when the mail did not leave, because the first was spent', async () => {
      await ready({
        user: withTwoFactor(),
        configure: (c) =>
          c.requestDataExport.mockRejectedValue(new ApiError(503, 'EMAIL_NOT_SENT', 'smtp')),
      });

      await userEvent.click(inSection().getByLabelText('קוד אימות'));
      await userEvent.paste('123456');
      await userEvent.click(sendButton());

      expect(await inSection().findByRole('alert')).toHaveTextContent('עם הקוד הבא מהאפליקציה');
      expect(inSection().getByLabelText('קוד אימות')).toHaveValue('');
    });

    it('does not keep a code that may have been spent when the server failed after accepting it', async () => {
      await ready({
        user: withTwoFactor(),
        configure: (c) =>
          c.requestDataExport.mockRejectedValue(new ApiError(500, 'BOOM', 'server')),
      });

      await userEvent.click(inSection().getByLabelText('קוד אימות'));
      await userEvent.paste('123456');
      await userEvent.click(sendButton());

      expect(await inSection().findByRole('alert')).toHaveTextContent('משהו השתבש');
      expect(inSection().getByLabelText('קוד אימות')).toHaveValue('');
    });

    it('keeps the code when the refusal came before it was looked at', async () => {
      await ready({
        user: withTwoFactor(),
        configure: (c) =>
          c.requestDataExport.mockRejectedValue(new ApiError(429, 'DATA_EXPORT_COOLDOWN', 'wait')),
      });

      await userEvent.click(inSection().getByLabelText('קוד אימות'));
      await userEvent.paste('123456');
      await userEvent.click(sendButton());

      expect(await inSection().findByRole('alert')).toHaveTextContent('המתינו רגע');
      expect(inSection().getByLabelText('קוד אימות')).toHaveValue('123456');
    });

    it('holds the code field while the request is out', async () => {
      await ready({
        user: withTwoFactor(),
        configure: (c) => c.requestDataExport.mockReturnValue(new Promise(() => {})),
      });

      await userEvent.click(inSection().getByLabelText('קוד אימות'));
      await userEvent.paste('123456');
      await userEvent.click(sendButton());

      expectFieldLocked(inSection().getByLabelText('קוד אימות'));
    });
  });
});
