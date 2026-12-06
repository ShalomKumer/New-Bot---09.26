import { screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../../api/http.js';
import {
  createFakeAdminUsersClient,
  sampleAdminBot,
  sampleAdminConsent,
  sampleAdminEvent,
  sampleAdminUser,
  sampleAdminUserDetail,
} from '../../../test/fakeAdminUsersClient.js';
import { createFakeAdminBotNumbersClient } from '../../../test/fakeBotNumbersClient.js';
import { loadingStatus } from '../../../test/loading.js';
import { renderApp } from '../../../test/render.js';
import { stubScreenWidth } from '../../../test/stubScreenWidth.js';
import { AdminUserPage } from './AdminUserPage.js';

const ID = '507f1f77bcf86cd799439011';

const renderPage = (client = createFakeAdminUsersClient(), route = `/admin/users/${ID}`) => {
  renderApp(
    <Routes>
      <Route path="/admin/users/:id" element={<AdminUserPage />} />
      <Route path="/admin/users" element={<p>the list</p>} />
    </Routes>,
    { route, adminUsersClient: client },
  );
  return client;
};

const section = (name: string): HTMLElement =>
  screen.getByRole('heading', { level: 2, name }).closest('section')!;

describe('AdminUserPage', () => {
  it('asks for the person in the address and shows the account', async () => {
    const client = createFakeAdminUsersClient({
      getUser: () =>
        Promise.resolve(
          sampleAdminUserDetail({
            user: sampleAdminUser({
              id: ID,
              email: 'dana@example.com',
              displayName: 'דנה כהן',
              twoFactorEnabled: true,
              signIn: { password: true, google: true },
            }),
          }),
        ),
    });
    renderPage(client);

    const account = await waitFor(() => section('חשבון'));
    expect(client.getUser).toHaveBeenCalledWith(ID);
    expect(screen.getByRole('heading', { level: 1, name: 'פרטי משתמש' })).toBeVisible();
    expect(within(account).getByText('dana@example.com')).toBeVisible();
    expect(within(account).getByText('דנה כהן')).toBeVisible();
    expect(within(account).getByText(ID)).toBeVisible();
    expect(within(account).getByText('פעיל')).toBeVisible();
    expect(within(account).getByText('מופעל')).toBeVisible();
    expect(within(account).getByText('סיסמה · Google')).toBeVisible();
    expect(within(account).getByText('אישר את הגרסה שבתוקף')).toBeVisible();
    expect(screen.getByText('הצפייה בדף הזה נרשמה ביומן האבטחה.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'לכל המשתמשים' })).toHaveAttribute(
      'href',
      '/admin/users',
    );
  });

  it('gives the address and the id the whole width of the card: the term above, so a narrow column does not cut them', async () => {
    renderPage(
      createFakeAdminUsersClient({
        getUser: () =>
          Promise.resolve(
            sampleAdminUserDetail({
              user: sampleAdminUser({ id: ID, email: 'mast5779770@gmail.com' }),
            }),
          ),
      }),
    );

    const account = await waitFor(() => section('חשבון'));

    for (const term of ['אימייל', 'מזהה']) {
      const row = within(account).getByText(term, { selector: 'dt' }).parentElement;
      expect(row).not.toHaveClass('sm:flex-row');
    }
    // Only the two Latin values are stacked: a short one stays beside its term.
    expect(within(account).getByText('שם', { selector: 'dt' }).parentElement).toHaveClass(
      'sm:flex-row',
    );
    expect(within(account).getByText('mast5779770@gmail.com')).toBeVisible();
  });

  it('says why the product is closed to a person who has not accepted the documents in force', async () => {
    const client = createFakeAdminUsersClient({
      getUser: () =>
        Promise.resolve(
          sampleAdminUserDetail({
            user: sampleAdminUser({
              emailVerified: false,
              legalCurrent: false,
              termsVersion: '2020-01-01',
              privacyVersion: null,
              lastLoginAt: null,
              signIn: { password: false, google: true },
              twoFactorEnabled: false,
            }),
          }),
        ),
    });
    renderPage(client);

    const account = await waitFor(() => section('חשבון'));
    expect(within(account).getByText(/לא אישר את הגרסה שבתוקף, והמוצר סגור בפניו/)).toBeVisible();
    expect(within(account).getByText('תנאים: 2020-01-01 · פרטיות: לא אישר')).toBeVisible();
    expect(within(account).getByText('לא נכנס עדיין')).toBeVisible();
    expect(within(account).getByText('כבוי')).toBeVisible();
    expect(within(account).getByText('Google')).toBeVisible();
  });

  it('shows empty sections as sentences, not as blanks', async () => {
    renderPage();

    await waitFor(() => section('חשבון'));
    expect(within(section('הסכמות')).getByText('אין הסכמות רשומות.')).toBeVisible();
    expect(within(section('בוטים')).getByText('אין בוטים.')).toBeVisible();
    expect(within(section('אירועי אבטחה אחרונים')).getByText('אין אירועים רשומים.')).toBeVisible();
  });

  it('lists the consents with the document, the version, where it was given and when', async () => {
    renderPage(
      createFakeAdminUsersClient({
        getUser: () =>
          Promise.resolve(
            sampleAdminUserDetail({
              consents: [
                sampleAdminConsent({ document: 'risk', via: 'bot_start', exchange: 'binance' }),
                sampleAdminConsent({ document: 'privacy', via: 'accept' }),
                sampleAdminConsent({
                  document: 'unheard-of',
                  via: 'somewhere',
                  version: '2099-01-01',
                }),
              ],
            }),
          ),
      }),
    );

    const consents = await waitFor(() => section('הסכמות'));
    const items = within(consents).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('גילוי סיכון · גרסה 2026-10-10');
    expect(items[0]).toHaveTextContent('בהפעלת בוט · Binance');
    expect(items[1]).toHaveTextContent('מדיניות פרטיות');
    expect(items[1]).toHaveTextContent('במסך האישור');
    // A value this page has no word for is shown as it came, not hidden.
    expect(items[2]).toHaveTextContent('unheard-of · גרסה 2099-01-01');
    expect(items[2]).toHaveTextContent('somewhere');
  });

  it('lists the bots with the strategy, the account, the state and why it stopped', async () => {
    renderPage(
      createFakeAdminUsersClient({
        getUser: () =>
          Promise.resolve(
            sampleAdminUserDetail({
              bots: [
                sampleAdminBot({
                  status: 'paused',
                  pauseReason: 'strategy_deactivated',
                  accountUsable: false,
                  lastTradeAt: '2026-10-05T12:00:00.000Z',
                }),
                sampleAdminBot({ id: 'conn-2', strategyName: null, status: 'active' }),
              ],
            }),
          ),
      }),
    );

    const bots = await waitFor(() => section('בוטים'));
    const stopped = within(bots).getByText('BTC 1D · אסטרטגיה 1').closest('li')!;
    const gone = within(bots).getByText('אסטרטגיה לא ידועה').closest('li')!;
    expect(stopped).toHaveTextContent('BTC 1D · אסטרטגיה 1');
    expect(stopped).toHaveTextContent('Binance · חשבון בוט BTC');
    expect(stopped).toHaveTextContent('מושהה');
    expect(stopped).toHaveTextContent('האסטרטגיה כובתה');
    expect(stopped).toHaveTextContent('אין קישוריות');
    expect(stopped).toHaveTextContent('עסקה אחרונה');
    expect(gone).toHaveTextContent('אסטרטגיה לא ידועה');
    expect(gone).toHaveTextContent('פעיל');
    expect(gone).toHaveTextContent('עוד לא סחר');
    expect(gone).not.toHaveTextContent('אין קישוריות');
  });

  it('says in words that the exchange rejected the key of a bot the system stopped for it', async () => {
    renderPage(
      createFakeAdminUsersClient({
        getUser: () =>
          Promise.resolve(
            sampleAdminUserDetail({
              bots: [
                sampleAdminBot({
                  status: 'paused',
                  pauseReason: 'key_rejected',
                  accountUsable: false,
                }),
              ],
            }),
          ),
      }),
    );

    const bots = await waitFor(() => section('בוטים'));
    expect(within(bots).getByText('בדיקת המפתח נכשלה')).toBeVisible();
    expect(within(bots).queryByText('key_rejected')).not.toBeInTheDocument();
  });

  it('leads from the events to the whole log of the account, and to who looked at it', async () => {
    renderPage();
    await waitFor(() => section('אירועי אבטחה אחרונים'));
    const events = section('אירועי אבטחה אחרונים');

    expect(within(events).getByRole('link', { name: 'כל היומן של החשבון' })).toHaveAttribute(
      'href',
      `/admin/audit?actor=${ID}`,
    );
    expect(within(events).getByRole('link', { name: 'מי צפה בחשבון הזה' })).toHaveAttribute(
      'href',
      `/admin/audit?target=${ID}`,
    );
  });

  it('lists the security events with the action, the address, the browser and the reason', async () => {
    renderPage(
      createFakeAdminUsersClient({
        getUser: () =>
          Promise.resolve(
            sampleAdminUserDetail({
              events: [
                sampleAdminEvent({
                  action: 'auth.login',
                  outcome: 'failure',
                  reason: 'wrong_password',
                  ip: '203.0.113.9',
                }),
                sampleAdminEvent({ action: 'account.rename', ip: null, browser: null, os: null }),
              ],
            }),
          ),
      }),
    );

    const events = await waitFor(() => section('אירועי אבטחה אחרונים'));
    const [failed, plain] = within(events).getAllByRole('listitem');
    expect(failed).toHaveTextContent('auth.login');
    expect(failed).toHaveTextContent('נכשל');
    expect(failed).toHaveTextContent('wrong_password');
    expect(failed).toHaveTextContent('203.0.113.9');
    expect(failed).toHaveTextContent('Chrome · Windows');
    expect(plain).toHaveTextContent('account.rename');
    expect(plain).not.toHaveTextContent('נכשל');
    expect(plain).not.toHaveTextContent('203.0.113.9');
    expect(within(events).queryByText(/מוצגים 50 האחרונים/)).not.toBeInTheDocument();
  });

  it('says a section is cut when the API says it is, and only then', async () => {
    renderPage(
      createFakeAdminUsersClient({
        getUser: () =>
          Promise.resolve(
            sampleAdminUserDetail({
              user: sampleAdminUser({ botCount: 130 }),
              consents: [sampleAdminConsent()],
              bots: [sampleAdminBot()],
              events: Array.from({ length: 50 }, (_, i) =>
                sampleAdminEvent({ action: `event.n${String(i)}` }),
              ),
              truncated: { consents: true, bots: true, events: true },
            }),
          ),
      }),
    );

    await waitFor(() => section('חשבון'));
    expect(within(section('אירועי אבטחה אחרונים')).getByText('מוצגים 50 האחרונים.')).toBeVisible();
    expect(within(section('בוטים')).getByText('מוצגים 1 הבוטים האחרונים, מתוך 130.')).toBeVisible();
    expect(within(section('הסכמות')).getByText('מוצגות 1 ההסכמות האחרונות.')).toBeVisible();
  });

  it('says nothing of a cut when a section is whole - exactly 50 events are all of them', async () => {
    renderPage(
      createFakeAdminUsersClient({
        getUser: () =>
          Promise.resolve(
            sampleAdminUserDetail({
              consents: [sampleAdminConsent()],
              bots: [sampleAdminBot()],
              events: Array.from({ length: 50 }, (_, i) =>
                sampleAdminEvent({ action: `event.n${String(i)}` }),
              ),
              truncated: { consents: false, bots: false, events: false },
            }),
          ),
      }),
    );

    await waitFor(() => section('חשבון'));
    expect(screen.queryByText(/מוצגים \d+ האחרונים|הבוטים האחרונים|ההסכמות האחרונות/)).toBeNull();
  });

  it('keeps each piece of mixed-direction text apart, so a Hebrew date never joins a Latin word', async () => {
    renderPage(
      createFakeAdminUsersClient({
        getUser: () =>
          Promise.resolve(
            sampleAdminUserDetail({
              consents: [
                sampleAdminConsent({ document: 'risk', via: 'bot_start', exchange: 'binance' }),
              ],
              bots: [sampleAdminBot({ accountLabel: 'My sub 1' })],
              events: [sampleAdminEvent({ ip: '2001:db8::1', browser: 'Chrome', os: 'Windows' })],
            }),
          ),
      }),
    );

    const consents = await waitFor(() => section('הסכמות'));
    expect(within(consents).getByText('Binance').tagName).toBe('BDI');
    for (const moment of document.querySelectorAll('time')) {
      expect(moment.firstElementChild?.tagName).toBe('BDI');
    }
    expect(within(section('בוטים')).getByText('My sub 1').tagName).toBe('BDI');
    const events = section('אירועי אבטחה אחרונים');
    expect(within(events).getByText('2001:db8::1')).toHaveAttribute('dir', 'ltr');
    expect(within(events).getByText('Chrome · Windows')).toHaveAttribute('dir', 'ltr');
    expect(within(events).getByText('Chrome · Windows').tagName).toBe('BDI');
  });

  it('shows names and labels that hold markup as the text they are', async () => {
    renderPage(
      createFakeAdminUsersClient({
        getUser: () =>
          Promise.resolve(
            sampleAdminUserDetail({
              user: sampleAdminUser({ displayName: '<img src=x onerror=alert(1)>' }),
              bots: [
                sampleAdminBot({
                  strategyName: '<b>bold</b>',
                  accountLabel: '<script>alert(2)</script>',
                }),
              ],
            }),
          ),
      }),
    );

    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeVisible();
    expect(screen.getByText('<script>alert(2)</script>')).toBeVisible();
    expect(screen.getByText('<b>bold</b>')).toBeVisible();
    expect(document.querySelector('img, script, b')).toBeNull();
  });

  describe('the design of the page (docs/design/admin.md, round 2)', () => {
    afterEach(() => vi.unstubAllGlobals());

    const rich = () =>
      createFakeAdminUsersClient({
        getUser: () =>
          Promise.resolve(
            sampleAdminUserDetail({
              user: sampleAdminUser({ id: ID, legalCurrent: false, termsVersion: '2020-01-01' }),
              bots: [
                sampleAdminBot({
                  status: 'paused',
                  pauseReason: 'strategy_deactivated',
                  accountUsable: false,
                }),
              ],
              consents: [sampleAdminConsent()],
              events: [sampleAdminEvent({ outcome: 'failure', reason: 'wrong_password' })],
            }),
          ),
      });

    it('puts the bots, and their numbers, before the consents: what the operator is asked most comes first', async () => {
      renderPage(rich());
      await waitFor(() => section('חשבון'));

      const names = screen
        .getAllByRole('heading', { level: 2 })
        .map((heading) => heading.textContent);
      expect(names).toEqual(['חשבון', 'בוטים', 'מספרי הבוטים', 'הסכמות', 'אירועי אבטחה אחרונים']);
    });

    it('asks for the numbers of the bots only when the operator presses, never when the page opens', async () => {
      const adminBotNumbersClient = createFakeAdminBotNumbersClient();
      renderApp(
        <Routes>
          <Route path="/admin/users/:id" element={<AdminUserPage />} />
        </Routes>,
        { route: `/admin/users/${ID}`, adminUsersClient: rich(), adminBotNumbersClient },
      );
      await waitFor(() => section('חשבון'));

      expect(screen.getByRole('button', { name: 'הצגת המספרים של הבוטים' })).toBeVisible();
      expect(adminBotNumbersClient.ofPerson).not.toHaveBeenCalled();
    });

    it('says that the look was recorded only once the page has loaded, never while it loads or when it did not', async () => {
      const waiting = createFakeAdminUsersClient({ getUser: () => new Promise(() => undefined) });
      renderPage(waiting);
      await waitFor(() => expect(loadingStatus()).toBeInTheDocument());
      expect(screen.queryByText('הצפייה בדף הזה נרשמה ביומן האבטחה.')).not.toBeInTheDocument();
    });

    it('says why the product is closed in a bordered note across the whole row, with the versions under it', async () => {
      renderPage(rich());
      const account = await waitFor(() => section('חשבון'));

      const term = within(account).getByText('מסמכים', { selector: 'dt' });
      // The note is not in a narrow column beside its term: the term is above it at every width.
      expect(term.parentElement).not.toHaveClass('sm:flex-row');
      const note = within(account)
        .getByText(/והמוצר סגור בפניו/)
        .closest('span.flex-col')!;
      expect(note).toHaveClass('border-ink');
      expect(note.querySelector('svg')).not.toBeNull();
      expect(within(note as HTMLElement).getByText(/תנאים: 2020-01-01/)).toBeVisible();
    });

    it('marks each state of a bot with words, and a missing connection as a problem', async () => {
      renderPage(rich());
      const bots = await waitFor(() => section('בוטים'));

      expect(within(bots).getByText('מושהה')).toBeVisible();
      expect(within(bots).getByText('האסטרטגיה כובתה')).toBeVisible();
      const problem = within(bots).getByText('אין קישוריות');
      expect(problem).toHaveClass('border-down');
      expect(problem.querySelector('svg')).not.toBeNull();
    });

    it('writes an action as a code, left to right, and a failure with a flag', async () => {
      renderPage(rich());
      const events = await waitFor(() => section('אירועי אבטחה אחרונים'));

      expect(within(events).getByText('auth.login')).toHaveAttribute('dir', 'ltr');
      expect(within(events).getByText('auth.login')).toHaveClass('font-mono');
      expect(within(events).getByText('נכשל')).toHaveClass('border-down');
    });

    it('has no filled button: the page only reads', async () => {
      renderPage(rich());
      await waitFor(() => section('חשבון'));

      expect(document.querySelector('main .bg-cta')).toBeNull();
    });

    it('has the account at the end and the lists at the start on a wide screen, and the account first in the markup at every width', async () => {
      stubScreenWidth(1200);
      renderPage(rich());
      const account = await waitFor(() => section('חשבון'));
      const bots = section('בוטים');

      expect(account.parentElement).toHaveClass('col-start-2');
      expect(bots.closest('.col-start-1')).not.toBeNull();
      // The account is first in the markup: a reader meets it first, wide or narrow.
      expect(account.compareDocumentPosition(bots) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
  });

  it('says the person is not found on a 404, with the way back, and no server text', async () => {
    renderPage(
      createFakeAdminUsersClient({
        getUser: () => Promise.reject(new ApiError(404, 'NOT_FOUND', 'SERVER WORDS')),
      }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'המשתמש לא נמצא. ייתכן שהחשבון נמחק',
    );
    expect(screen.queryByText(/SERVER WORDS/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'לכל המשתמשים' })).toBeVisible();
    expect(screen.queryByRole('heading', { level: 2, name: 'חשבון' })).not.toBeInTheDocument();
    // A page that did not load was not looked at, so it does not say that the look was recorded.
    expect(screen.queryByText('הצפייה בדף הזה נרשמה ביומן האבטחה.')).not.toBeInTheDocument();
  });

  it('sends a person whose email is not verified to verify it', async () => {
    renderApp(
      <Routes>
        <Route path="/admin/users/:id" element={<AdminUserPage />} />
        <Route path="/verify-email" element={<p>verify first</p>} />
      </Routes>,
      {
        route: `/admin/users/${ID}`,
        adminUsersClient: createFakeAdminUsersClient({
          getUser: () => Promise.reject(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x')),
        }),
      },
    );

    expect(await screen.findByText('verify first')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says what went wrong for any other failure', async () => {
    renderPage(
      createFakeAdminUsersClient({
        getUser: () => Promise.reject(new ApiError(500, 'INTERNAL_ERROR', 'boom')),
      }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('משהו השתבש. נסו שוב');
  });
});
