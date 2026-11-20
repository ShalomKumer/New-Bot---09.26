import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { AdminConsentsReport } from '../../../api/adminConsentsClient.js';
import { ApiError, NetworkError } from '../../../api/http.js';
import {
  createFakeAdminConsentsClient,
  emptyBots,
  sampleConsentsReport,
} from '../../../test/fakeAdminConsentsClient.js';
import { renderApp } from '../../../test/render.js';
import { AdminConsentsPage } from './AdminConsentsPage.js';

const renderPage = (client = createFakeAdminConsentsClient()) => {
  renderApp(
    <Routes>
      <Route path="/admin/consents" element={<AdminConsentsPage />} />
      <Route path="/admin/users" element={<p>the people list</p>} />
      <Route path="/verify-email" element={<p>verify first</p>} />
    </Routes>,
    { route: '/admin/consents', adminConsentsClient: client },
  );
  return client;
};

const section = (name: string): HTMLElement =>
  screen.getByRole('heading', { level: 2, name }).closest('section')!;

const valueOf = (container: HTMLElement, term: string): string => {
  const dt = within(container).getByText(term, { selector: 'dt' });
  return dt.nextElementSibling?.textContent ?? '';
};

describe('AdminConsentsPage', () => {
  it('asks for the report once and shows the accounts: how many are open, and how many are closed', async () => {
    const client = renderPage();

    expect(await screen.findByRole('heading', { level: 2, name: 'חשבונות' })).toBeVisible();
    expect(client.getReport).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { level: 1, name: 'הסכמות' })).toBeVisible();

    const accounts = section('חשבונות');
    expect(valueOf(accounts, 'סך הכול')).toBe('10');
    expect(valueOf(accounts, 'פתוחים לשימוש')).toBe('8 80%');
    expect(valueOf(accounts, 'סגורים עד שיאשרו')).toBe('2 20%');
  });

  it('links from the closed accounts to the people who have not accepted', async () => {
    renderPage();

    const link = await screen.findByRole('link', { name: 'מי לא אישר' });
    expect(link).toHaveAttribute('href', '/admin/users?legal=pending');
    await userEvent.click(link);
    expect(await screen.findByText('the people list')).toBeVisible();
  });

  it('offers no link, and says so, when everyone has accepted', async () => {
    renderPage(
      createFakeAdminConsentsClient({
        getReport: () =>
          Promise.resolve(sampleConsentsReport({ accounts: { total: 4, open: 4, closed: 0 } })),
      }),
    );

    expect(await screen.findByText('כל החשבונות אישרו את המסמכים בתוקף.')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'מי לא אישר' })).not.toBeInTheDocument();
  });

  it('shows each document: the version in force, who accepted it, an older one, or never - and the versions held', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 2, name: 'חשבונות' });

    const terms = section('תנאי שימוש');
    expect(within(terms).getByText(/הגרסה בתוקף:/)).toHaveTextContent('הגרסה בתוקף: 2026-10-10');
    expect(valueOf(terms, 'אישרו את הגרסה בתוקף')).toBe('8 80%');
    expect(valueOf(terms, 'אישרו גרסה אחרת')).toBe('1 10%');
    expect(valueOf(terms, 'לא אישרו אף פעם')).toBe('1 10%');
    const rows = within(terms).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('גרסה 2026-10-108 חשבונותבתוקף');
    expect(rows[1]).toHaveTextContent('גרסה 2026-01-01חשבון אחד');
    expect(within(rows[1]!).queryByText('בתוקף')).not.toBeInTheDocument();

    const privacy = section('מדיניות פרטיות');
    expect(valueOf(privacy, 'אישרו את הגרסה בתוקף')).toBe('9 90%');
    expect(valueOf(privacy, 'אישרו גרסה אחרת')).toBe('0 0%');
  });

  it('never rounds a share up to 100% when someone is missing', async () => {
    renderPage(
      createFakeAdminConsentsClient({
        getReport: () =>
          Promise.resolve(
            sampleConsentsReport({
              accounts: { total: 1000, open: 999, closed: 1 },
              documents: {
                terms: { accepted: 999, older: 1, never: 0, versions: [] },
                privacy: { accepted: 1000, older: 0, never: 0, versions: [] },
              },
            }),
          ),
      }),
    );
    await screen.findByRole('heading', { level: 2, name: 'חשבונות' });

    expect(valueOf(section('חשבונות'), 'פתוחים לשימוש')).toBe('999 99%');
    expect(valueOf(section('תנאי שימוש'), 'אישרו את הגרסה בתוקף')).toBe('999 99%');
    expect(valueOf(section('מדיניות פרטיות'), 'אישרו את הגרסה בתוקף')).toBe('1000 100%');
  });

  it('shows dashes, not NaN, when there is nobody', async () => {
    renderPage(
      createFakeAdminConsentsClient({
        getReport: () =>
          Promise.resolve(
            sampleConsentsReport({
              accounts: { total: 0, open: 0, closed: 0 },
              documents: {
                terms: { accepted: 0, older: 0, never: 0, versions: [] },
                privacy: { accepted: 0, older: 0, never: 0, versions: [] },
              },
              bots: emptyBots(),
            }),
          ),
      }),
    );
    await screen.findByRole('heading', { level: 2, name: 'חשבונות' });

    expect(valueOf(section('חשבונות'), 'פתוחים לשימוש')).toBe('0 —');
    expect(document.body).not.toHaveTextContent('NaN');
    // No versions to list, so no list and no heading for it.
    expect(screen.queryByRole('heading', { level: 3, name: 'לפי גרסה' })).not.toBeInTheDocument();
  });

  it('counts the bots by the risk disclosure on record, all and running', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 2, name: 'חשבונות' });

    const risk = section('גילוי סיכון');
    expect(within(risk).getByText('2026-10-10', { selector: 'bdi' })).toBeVisible();
    const [all, running] = within(risk)
      .getAllByRole('term')
      .filter((t) => t.textContent === 'בוטים');
    expect(all?.nextElementSibling).toHaveTextContent('5');
    expect(running?.nextElementSibling).toHaveTextContent('4');
    expect(within(risk).getAllByText('באישור גרסה אחרת', { selector: 'dt' })).toHaveLength(2);
    expect(within(risk).getByText(/הדוח רק סופר/)).toBeVisible();
  });

  describe('the check of the evidence', () => {
    it('says it is in order when no account is missing its proof', async () => {
      renderPage();

      const evidence = await screen.findByRole('heading', { level: 2, name: 'בדיקת ראיות' });
      const card = evidence.closest('section')!;
      expect(within(card).getByText('תקין')).toBeVisible();
      expect(within(card).queryByRole('alert')).not.toBeInTheDocument();
    });

    it('raises an alert with the number when accounts are missing their proof', async () => {
      renderPage(
        createFakeAdminConsentsClient({
          getReport: () =>
            Promise.resolve(sampleConsentsReport({ evidence: { accountsWithoutProof: 3 } })),
        }),
      );

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('3 חשבונות מסומנים כמי שאישרו ואין להם שורת הסכמה תואמת');
      expect(screen.queryByText('תקין')).not.toBeInTheDocument();
    });

    it('says "one account" for one, not "1 accounts"', async () => {
      renderPage(
        createFakeAdminConsentsClient({
          getReport: () =>
            Promise.resolve(sampleConsentsReport({ evidence: { accountsWithoutProof: 1 } })),
        }),
      );

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'חשבון אחד מסומן כמי שאישר ואין לו שורת הסכמה תואמת',
      );
      expect(screen.getByRole('alert')).not.toHaveTextContent('1 חשבונות');
    });
  });

  it('shows the spinner, not the old numbers, while a refresh is out - and asks again', async () => {
    let answer: (report: AdminConsentsReport) => void = () => undefined;
    let calls = 0;
    const client = createFakeAdminConsentsClient({
      getReport: () => {
        calls += 1;
        return calls === 1
          ? Promise.resolve(sampleConsentsReport())
          : new Promise((resolve) => {
              answer = resolve;
            });
      },
    });
    renderPage(client);
    await screen.findByRole('heading', { level: 2, name: 'חשבונות' });

    await userEvent.click(screen.getByRole('button', { name: 'רענון' }));

    // The loading screen tells a screen reader the one word, in a status region of its own.
    await waitFor(() =>
      expect(screen.getAllByRole('status').some((region) => region.textContent === 'טוען')).toBe(
        true,
      ),
    );
    expect(screen.queryByRole('heading', { level: 2, name: 'חשבונות' })).not.toBeInTheDocument();
    // The button that was pressed is still there, busy, and the keyboard did not lose it.
    const pressed = screen.getByRole('button', { name: 'רענון' });
    expect(pressed).toHaveAttribute('aria-busy', 'true');
    expect(pressed).toHaveFocus();
    answer(sampleConsentsReport({ accounts: { total: 11, open: 9, closed: 2 } }));
    await waitFor(() => expect(valueOf(section('חשבונות'), 'סך הכול')).toBe('11'));
    expect(client.getReport).toHaveBeenCalledTimes(2);
  });

  it('says when the report could not be loaded, and does not show numbers', async () => {
    renderPage(
      createFakeAdminConsentsClient({ getReport: () => Promise.reject(new NetworkError()) }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
    expect(screen.queryByRole('heading', { level: 2, name: 'חשבונות' })).not.toBeInTheDocument();
    // The refresh button is there to try again.
    expect(screen.getByRole('button', { name: 'רענון' })).toBeVisible();
  });

  it('sends an account that has not verified its address to the verification page, without an error', async () => {
    renderPage(
      createFakeAdminConsentsClient({
        getReport: () =>
          Promise.reject(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'server text, never shown')),
      }),
    );

    expect(await screen.findByText('verify first')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('tells a screen reader that the report loaded', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 2, name: 'חשבונות' });
    await waitFor(() =>
      expect(document.querySelector('.sr-only[aria-live]')?.textContent).toContain('הדוח נטען'),
    );
  });

  describe('the design of the report (docs/design/admin.md, "The consents report")', () => {
    it('writes every count as a number of its own, left to right, in a tile of a list of terms and values', async () => {
      renderPage();
      const accounts = await screen.findByRole('heading', { level: 2, name: 'חשבונות' });

      const values = within(accounts.closest('section')!).getAllByRole('definition');
      expect(values).toHaveLength(3);
      for (const value of values) {
        expect(value.querySelector('bdi.num')).not.toBeNull();
      }
    });

    it('draws the bar as decoration only: hidden from a screen reader, and the tiles say the same in words', async () => {
      renderPage();
      await screen.findByRole('heading', { level: 2, name: 'חשבונות' });

      const terms = section('תנאי שימוש');
      const bar = terms.querySelector('i')?.parentElement;
      expect(bar).toHaveAttribute('aria-hidden', 'true');
      expect(within(bar!).queryByText(/./)).not.toBeInTheDocument();
      expect(valueOf(terms, 'אישרו את הגרסה בתוקף')).toBe('8 80%');
    });

    it('has no filled button and no character: the page only reads (rules 2 and 14)', async () => {
      renderPage();
      await screen.findByRole('heading', { level: 2, name: 'חשבונות' });

      expect(document.querySelector('main .bg-cta')).toBeNull();
      expect(document.querySelector('main [data-or]')).toBeNull();
    });
  });

  it('says that looking is recorded', async () => {
    renderPage();
    expect(await screen.findByText(/כל צפייה בדוח נרשמת ביומן האבטחה/)).toBeVisible();
  });
});
