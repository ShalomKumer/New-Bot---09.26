import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { Connection } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { createFakeBotsClient, sampleConnection } from '../../test/fakeBotsClient.js';
import { createFakeProposalsClient } from '../../test/fakeProposalsClient.js';
import { waitForLoaded } from '../../test/loading.js';
import { renderApp } from '../../test/render.js';
import { BotPage } from './BotPage.js';

// The dialog that changes how a bot trades (docs/design/data-pages.md): one dialog for both ways. jsdom has no modal dialog, so
// `test/dialogStandIn.ts` stands in for it; that the page behind is inert and that Tab stays inside is the browser's own.

const ID = 'conn-1';
const NAME = 'BTC 1D · אסטרטגיה 1';
const TO_AUTO = `להעביר את הבוט ${NAME} למסחר אוטומטי?`;
const TO_MANUAL = `להעביר את הבוט ${NAME} למסחר ידני?`;
const PASSWORD = 'correct horse battery staple';

const renderBot = async ({
  mode = 'manual',
  twoFactor = false,
}: { mode?: 'auto' | 'manual'; twoFactor?: boolean } = {}) => {
  const botsClient = createFakeBotsClient();
  const connection = sampleConnection({ id: ID, mode });
  botsClient.getConnection.mockResolvedValue(connection);
  const proposalsClient = createFakeProposalsClient();
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(
    sampleUser({ emailVerified: true, twoFactorEnabled: twoFactor, legalPending: [] }),
  );
  renderApp(
    <Routes>
      <Route path="/bots/:id" element={<BotPage />} />
      <Route path="/bots" element={<p>my bots page</p>} />
      <Route path="/account/add-password" element={<p>add password page</p>} />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { route: `/bots/${ID}`, botsClient, proposalsClient, client },
  );
  await screen.findByRole('heading', { level: 1, name: NAME });
  await waitFor(() => expect(client.me).toHaveBeenCalled());
  await waitForLoaded();
  return { botsClient, proposalsClient, client, connection };
};

const open = () => userEvent.click(screen.getByRole('button', { name: 'שינוי מצב המסחר' }));
const dialogOf = (name: string) => screen.getByRole('alertdialog', { name });
/** The confirming button of the open question, by its own words (the question is named for the act, the button for its verb). */
const confirm = (label: string) =>
  within(screen.getByRole('alertdialog')).getByRole('button', { name: label });
const typePassword = (value = PASSWORD) =>
  userEvent.type(screen.getByLabelText('סיסמה נוכחית'), value);
const modeFlag = () => document.querySelector('main header span[tabindex="-1"]');
const announcement = () => document.querySelector('.sr-only[aria-live]');
const asAuto = (connection: Connection): Connection => ({ ...connection, mode: 'auto' });

describe('the dialog that changes the mode', () => {
  describe('to automatic', () => {
    it('names the act, says what it does and what it costs, starts on "ביטול" and asks for the password', async () => {
      await renderBot();

      await open();

      const dialog = dialogOf(TO_AUTO);
      expect(dialog).toHaveAccessibleDescription(
        /מהאות הבא הבוט יסחר ב-100% מהיתרה בלי שתאשרו.*הבוט יפעל גם כשאתם לא באתר/,
      );
      expect(within(dialog).getByRole('button', { name: 'ביטול' })).toHaveFocus();
      expect(within(dialog).getByLabelText('סיסמה נוכחית')).toHaveAttribute('type', 'password');
      expect(within(dialog).queryByLabelText('קוד אימות')).not.toBeInTheDocument();
      // The change is reversible and the dialog is not a guided flow: a thick outline, not an orange or a red button.
      expect(confirm('מעבר למסחר אוטומטי').className).toContain('border-ink');
    });

    it('asks for the code of two-factor too, when the account has it', async () => {
      await renderBot({ twoFactor: true });

      await open();

      expect(within(dialogOf(TO_AUTO)).getByLabelText('קוד אימות')).toBeInTheDocument();
    });

    it('is refused on the page with no password: the error is under the field, the focus is there, nothing is sent', async () => {
      const { botsClient } = await renderBot();
      await open();

      await userEvent.click(confirm('מעבר למסחר אוטומטי'));

      const field = screen.getByLabelText('סיסמה נוכחית');
      expect(field).toHaveAttribute('aria-invalid', 'true');
      expect(field).toHaveAccessibleDescription('נא להזין סיסמה');
      await waitFor(() => expect(field).toHaveFocus());
      expect(botsClient.changeConnectionMode).not.toHaveBeenCalled();
    });

    it('sends the password and nothing more, then closes, says it, shows the new mode and puts the focus on its flag', async () => {
      const { botsClient, connection } = await renderBot();
      botsClient.changeConnectionMode.mockResolvedValue(asAuto(connection));
      botsClient.getConnection.mockResolvedValue(asAuto(connection));
      await open();
      await typePassword();

      await userEvent.click(confirm('מעבר למסחר אוטומטי'));

      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(botsClient.changeConnectionMode).toHaveBeenCalledWith(ID, {
        mode: 'auto',
        currentPassword: PASSWORD,
      });
      expect(modeFlag()).toHaveTextContent('מסחר אוטומטי');
      expect(announcement()).toHaveTextContent('מצב המסחר שונה לאוטומטי');
      // The dialog gave the focus back to the link that opened it; the page then moved it to what changed: the flag.
      await waitFor(() => expect(modeFlag()).toHaveFocus());
      expect(screen.getByText(/הבוט סוחר אוטומטית/)).toBeVisible();
    });

    it('sends the code too, without its space, when the account has two-factor', async () => {
      const { botsClient, connection } = await renderBot({ twoFactor: true });
      botsClient.changeConnectionMode.mockResolvedValue(asAuto(connection));
      await open();
      await typePassword();
      await userEvent.type(screen.getByLabelText('קוד אימות'), '123 456');

      await userEvent.click(confirm('מעבר למסחר אוטומטי'));

      await waitFor(() =>
        expect(botsClient.changeConnectionMode).toHaveBeenCalledWith(ID, {
          mode: 'auto',
          currentPassword: PASSWORD,
          twoFactorCode: '123456',
        }),
      );
    });

    it('asks for the code under its own field when it is missing, and takes a backup code from the switch', async () => {
      const { botsClient } = await renderBot({ twoFactor: true });
      await open();
      await typePassword();

      await userEvent.click(confirm('מעבר למסחר אוטומטי'));

      const code = screen.getByLabelText('קוד אימות');
      expect(code).toHaveAttribute('aria-invalid', 'true');
      await waitFor(() => expect(code).toHaveFocus());
      expect(botsClient.changeConnectionMode).not.toHaveBeenCalled();

      await userEvent.click(screen.getByRole('button', { name: /קוד גיבוי/ }));
      expect(screen.getByLabelText('קוד גיבוי')).toBeInTheDocument();
    });

    it('is sent by Enter in the password field - once - and never as a cancel', async () => {
      const { botsClient, connection } = await renderBot();
      botsClient.changeConnectionMode.mockResolvedValue(asAuto(connection));
      await open();

      await userEvent.type(screen.getByLabelText('סיסמה נוכחית'), `${PASSWORD}{Enter}`);

      await waitFor(() => expect(botsClient.changeConnectionMode).toHaveBeenCalledTimes(1));
    });

    it('holds the form while it sends: the field read-only, the button waiting, never disabled, and no way out of the question', async () => {
      const { botsClient } = await renderBot();
      botsClient.changeConnectionMode.mockReturnValue(new Promise(() => undefined));
      await open();
      await typePassword();

      await userEvent.click(confirm('מעבר למסחר אוטומטי'));

      expect(screen.getByLabelText('סיסמה נוכחית')).toHaveAttribute('readonly');
      expect(confirm('מעבר למסחר אוטומטי')).toHaveAttribute('aria-disabled', 'true');
      expect(within(dialogOf(TO_AUTO)).getByRole('button', { name: 'ביטול' })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
      await userEvent.click(confirm('מעבר למסחר אוטומטי'));
      expect(botsClient.changeConnectionMode).toHaveBeenCalledTimes(1);
    });

    it('says the password is wrong under the field, empties it, and keeps the question open', async () => {
      const { botsClient } = await renderBot();
      botsClient.changeConnectionMode.mockRejectedValue(
        new ApiError(401, 'INCORRECT_PASSWORD', 'raw server text'),
      );
      await open();
      await typePassword();

      await userEvent.click(confirm('מעבר למסחר אוטומטי'));

      const field = await screen.findByLabelText('סיסמה נוכחית');
      await waitFor(() => expect(field).toHaveAccessibleDescription('הסיסמה הנוכחית שגויה'));
      expect(field).toHaveValue('');
      await waitFor(() => expect(field).toHaveFocus());
      expect(dialogOf(TO_AUTO)).toBeInTheDocument();
      expect(screen.queryByText('raw server text')).not.toBeInTheDocument();
    });

    it('says the code is wrong under the code field', async () => {
      const { botsClient } = await renderBot({ twoFactor: true });
      botsClient.changeConnectionMode.mockRejectedValue(
        new ApiError(401, 'INVALID_TWO_FACTOR_CODE', 'x'),
      );
      await open();
      await typePassword();
      await userEvent.type(screen.getByLabelText('קוד אימות'), '123456');

      await userEvent.click(confirm('מעבר למסחר אוטומטי'));

      const code = await screen.findByLabelText('קוד אימות');
      await waitFor(() => expect(code).toHaveAccessibleDescription(/הקוד שגוי או שכבר שומש/));
    });

    it('says too many tries in words, in the dialog, and holds no password for another try', async () => {
      const { botsClient } = await renderBot();
      botsClient.changeConnectionMode.mockRejectedValue(new ApiError(429, 'ACCOUNT_LOCKED', 'x'));
      await open();
      await typePassword();

      await userEvent.click(confirm('מעבר למסחר אוטומטי'));

      expect(await within(dialogOf(TO_AUTO)).findByRole('alert')).toHaveTextContent(
        'יותר מדי ניסיונות כושלים',
      );
      expect(screen.getByLabelText('סיסמה נוכחית')).toHaveValue('');
    });

    it('tells a Google-only account to add a password first, with the way to do it', async () => {
      const { botsClient } = await renderBot();
      botsClient.changeConnectionMode.mockRejectedValue(new ApiError(409, 'NO_PASSWORD', 'x'));
      await open();
      await typePassword();

      await userEvent.click(confirm('מעבר למסחר אוטומטי'));

      const alert = await within(dialogOf(TO_AUTO)).findByRole('alert');
      expect(alert).toHaveTextContent('החשבון הזה נכנס עם Google ואין לו סיסמה');
      expect(within(alert).getByRole('link', { name: 'הוספת סיסמה לחשבון' })).toHaveAttribute(
        'href',
        '/account/add-password',
      );
    });

    it('says the documents must be accepted first, and keeps no password for after the page moves', async () => {
      const { botsClient } = await renderBot();
      botsClient.changeConnectionMode.mockRejectedValue(
        new ApiError(403, 'LEGAL_CONSENT_REQUIRED', 'x'),
      );
      await open();
      await typePassword();

      await userEvent.click(confirm('מעבר למסחר אוטומטי'));

      expect(await within(dialogOf(TO_AUTO)).findByRole('alert')).toHaveTextContent(
        'כדי להמשיך יש לאשר את תנאי השימוש',
      );
      expect(screen.getByLabelText('סיסמה נוכחית')).toHaveValue('');
    });

    it.each([
      ['MODE_UNCHANGED', 'הבוט כבר במצב הזה'],
      ['MODE_CHANGED_CONCURRENTLY', 'מצב הבוט השתנה בינתיים'],
    ])(
      'closes the question, says so on the page and reads the bot again after %s: it is not as the page showed it',
      async (code, words) => {
        const { botsClient, connection } = await renderBot();
        botsClient.changeConnectionMode.mockRejectedValue(new ApiError(409, code, 'x'));
        await open();
        await typePassword();
        botsClient.getConnection.mockClear();
        botsClient.getConnection.mockResolvedValue(asAuto(connection));

        await userEvent.click(confirm('מעבר למסחר אוטומטי'));

        await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
        expect(await screen.findByRole('alert')).toHaveTextContent(words);
        await waitFor(() => expect(botsClient.getConnection).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(modeFlag()).toHaveTextContent('מסחר אוטומטי'));
      },
    );

    it('holds nothing of a question that was cancelled: asked again, the field is empty and nothing was sent', async () => {
      const { botsClient } = await renderBot();
      await open();
      await typePassword();

      await userEvent.click(within(dialogOf(TO_AUTO)).getByRole('button', { name: 'ביטול' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      await open();

      expect(screen.getByLabelText('סיסמה נוכחית')).toHaveValue('');
      expect(botsClient.changeConnectionMode).not.toHaveBeenCalled();
    });
  });

  describe('to manual', () => {
    it('is one press: it asks for nothing, says an unapproved proposal waits with no time limit and that a sell not approved leaves the position open', async () => {
      const { botsClient, connection } = await renderBot({ mode: 'auto' });
      botsClient.changeConnectionMode.mockResolvedValue({ ...connection, mode: 'manual' });
      await open();

      const dialog = dialogOf(TO_MANUAL);
      expect(dialog).toHaveAccessibleDescription(
        /הצעה שלא תאשרו לא תישלח לבורסה, והיא ממתינה לכם בלי מגבלת זמן.*מכירה שלא אושרה משאירה את הפוזיציה פתוחה/,
      );
      expect(dialog).not.toHaveAccessibleDescription(/ותפוג/);
      expect(within(dialog).queryByLabelText('סיסמה נוכחית')).not.toBeInTheDocument();
      await userEvent.click(confirm('מעבר למסחר ידני'));

      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(botsClient.changeConnectionMode).toHaveBeenCalledWith(ID, { mode: 'manual' });
      expect(announcement()).toHaveTextContent('מצב המסחר שונה לידני');
      await waitFor(() => expect(modeFlag()).toHaveFocus());
    });

    it('is the safe first choice for a bot that has none', async () => {
      const botsClient = createFakeBotsClient();
      botsClient.getConnection.mockResolvedValue(sampleConnection({ id: ID }));
      renderApp(
        <Routes>
          <Route path="/bots/:id" element={<BotPage />} />
        </Routes>,
        { route: `/bots/${ID}`, botsClient, proposalsClient: createFakeProposalsClient() },
      );
      await screen.findByRole('heading', { level: 1, name: NAME });

      await open();

      expect(dialogOf(TO_MANUAL)).toBeInTheDocument();
    });

    it('says why it failed, in the dialog, and keeps it open', async () => {
      const { botsClient } = await renderBot({ mode: 'auto' });
      botsClient.changeConnectionMode.mockRejectedValue(
        new ApiError(503, 'MODE_CHANGE_NOT_RECORDED', 'raw'),
      );
      await open();

      await userEvent.click(confirm('מעבר למסחר ידני'));

      const alert = await within(dialogOf(TO_MANUAL)).findByRole('alert');
      expect(alert).toHaveTextContent('המצב לא שונה, כי אי אפשר היה לרשום את השינוי');
      expect(alert).not.toHaveTextContent('raw');
    });
  });
});
