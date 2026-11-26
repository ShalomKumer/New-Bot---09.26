import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { AdminAuditPage as AuditPage } from '../../../api/adminAuditClient.js';
import { ApiError, NetworkError } from '../../../api/http.js';
import {
  createFakeAdminAuditClient,
  sampleAuditEntry,
} from '../../../test/fakeAdminAuditClient.js';
import { loadingStatus } from '../../../test/loading.js';
import { renderApp } from '../../../test/render.js';
import { useTimeZone } from '../../../test/timeZone.js';
import { AdminAuditPage } from './AdminAuditPage.js';

const PERSON = '507f1f77bcf86cd799439011';
const OTHER = '507f1f77bcf86cd799439022';

/** Shows where the router is, and can step back: the address is part of what this page is. */
const Probe = () => {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output aria-label="where">{`${location.pathname}${location.search}`}</output>
      <button type="button" onClick={() => void navigate(-1)}>
        חזרה בהיסטוריה
      </button>
    </>
  );
};

const renderPage = (client = createFakeAdminAuditClient(), route = '/admin/audit') => {
  renderApp(
    <Routes>
      <Route
        path="/admin/audit"
        element={
          <>
            <AdminAuditPage />
            <Probe />
          </>
        }
      />
      <Route path="/admin/users/:id" element={<p>one person page</p>} />
      <Route path="/verify-email" element={<p>verify first</p>} />
    </Routes>,
    { route, adminAuditClient: client },
  );
  return client;
};

const where = () => screen.getByLabelText('where').textContent;
const page = (...entries: ReturnType<typeof sampleAuditEntry>[]): AuditPage => ({
  entries,
  nextCursor: null,
});
const day = (year: number, month: number, date: number) =>
  new Date(year, month - 1, date).toISOString();

describe('AdminAuditPage', () => {
  it('asks for the newest entries with no filter and shows each with what matters', async () => {
    const client = createFakeAdminAuditClient({
      listAudit: () =>
        Promise.resolve(
          page(
            sampleAuditEntry({
              id: 'a'.repeat(24),
              action: 'auth.login',
              outcome: 'failure',
              reason: 'wrong_password',
              actor: { id: PERSON, email: 'dana@example.com' },
              ip: '198.51.100.7',
              browser: 'Chrome',
              os: 'Windows',
            }),
            sampleAuditEntry({
              id: 'b'.repeat(24),
              action: 'admin.user_view',
              actor: { id: OTHER, email: 'admin@example.com' },
              target: { type: 'user', id: PERSON },
              ip: null,
              browser: null,
              os: null,
            }),
          ),
        ),
    });
    renderPage(client);

    expect(await screen.findByText('מוצגים 2 אירועים')).toBeVisible();
    expect(client.listAudit).toHaveBeenCalledWith({});
    expect(screen.getByRole('heading', { level: 1, name: 'יומן אבטחה' })).toBeVisible();

    const failed = document.getElementById(`entry-${'a'.repeat(24)}`)!;
    expect(within(failed).getByText('כניסה')).toBeVisible();
    expect(within(failed).getByText('נכשל')).toBeVisible();
    // The code of the action and the reason stay as written: they are what is searched for elsewhere.
    expect(within(failed).getByText('auth.login')).toBeVisible();
    expect(within(failed).getByText('wrong_password')).toBeVisible();
    expect(within(failed).getByRole('link', { name: 'dana@example.com' })).toHaveAttribute(
      'href',
      `/admin/users/${PERSON}`,
    );
    expect(within(failed).getByText('198.51.100.7')).toBeVisible();
    expect(within(failed).getByText('Chrome · Windows')).toBeVisible();

    const view = document.getElementById(`entry-${'b'.repeat(24)}`)!;
    expect(within(view).getByText('צפייה בדף של משתמש')).toBeVisible();
    expect(within(view).queryByText('נכשל')).not.toBeInTheDocument();
    expect(within(view).getByRole('link', { name: PERSON })).toHaveAttribute(
      'href',
      `/admin/users/${PERSON}`,
    );
    expect(within(view).getByText(/על משתמש/)).toBeVisible();
  });

  describe('the design of the log (docs/design/admin.md, "The security log")', () => {
    const twoEntries = () =>
      renderPage(
        createFakeAdminAuditClient({
          listAudit: () =>
            Promise.resolve(
              page(
                sampleAuditEntry({ id: 'a'.repeat(24), action: 'auth.login', outcome: 'failure' }),
                sampleAuditEntry({ id: 'b'.repeat(24), action: 'admin.user_view' }),
              ),
            ),
        }),
      );

    it('is rows in one named list and has no panel: an entry has no page of its own (rule 19)', async () => {
      twoEntries();

      const list = await screen.findByRole('list', { name: 'אירועי האבטחה' });
      expect(within(list).getAllByRole('listitem')).toHaveLength(2);
      expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    });

    it('says what happened first in a row, so a screen reader hears it before who and when', async () => {
      twoEntries();

      await screen.findByText('מוצגים 2 אירועים');
      const row = document.getElementById(`entry-${'a'.repeat(24)}`)!;
      const parts = [...row.children].map((part) => part.textContent ?? '');
      expect(parts[0]).toContain('כניסה');
      expect(parts[0]).toContain('נכשל');
      expect(parts[1]).toContain('dana@example.com');
    });

    it('marks a failure with words, an icon and an edge, never with colour alone (rule 20)', async () => {
      twoEntries();

      await screen.findByText('מוצגים 2 אירועים');
      const row = document.getElementById(`entry-${'a'.repeat(24)}`)!;
      const flag = within(row).getByText('נכשל');
      expect(flag.querySelector('svg')).not.toBeNull();
      expect(flag).toHaveClass('border-down');
    });

    it('has one filled button, the one that filters', async () => {
      twoEntries();
      await screen.findByText('מוצגים 2 אירועים');

      const filled = [...document.querySelectorAll('main .bg-cta')];
      expect(filled).toHaveLength(1);
      expect(filled[0]).toHaveTextContent('סינון');
    });
  });

  it('shows an entry nobody made, one whose account is gone, and one it has no words for', async () => {
    renderPage(
      createFakeAdminAuditClient({
        listAudit: () =>
          Promise.resolve(
            page(
              sampleAuditEntry({ id: 'a'.repeat(24), actor: null }),
              sampleAuditEntry({
                id: 'b'.repeat(24),
                actor: { id: PERSON, email: null },
                action: 'account.delete',
              }),
              sampleAuditEntry({ id: 'c'.repeat(24), action: 'newer.action' }),
            ),
          ),
      }),
    );

    const nobody = (await screen.findByText('אירוע בלי חשבון')).closest('li')!;
    expect(within(nobody).queryByRole('link')).not.toBeInTheDocument();

    const gone = document.getElementById(`entry-${'b'.repeat(24)}`)!;
    expect(within(gone).getByText(/חשבון שנמחק/)).toBeVisible();
    expect(within(gone).getByText(PERSON)).toBeVisible();
    // There is no page to go to for a person who is gone.
    expect(within(gone).queryByRole('link')).not.toBeInTheDocument();

    // Shown as it came - never hidden - and once: the words ARE the code.
    const unknown = document.getElementById(`entry-${'c'.repeat(24)}`)!;
    expect(within(unknown).getAllByText('newer.action')).toHaveLength(1);
  });

  it('shows an address that holds markup as the text it is', async () => {
    renderPage(
      createFakeAdminAuditClient({
        listAudit: () =>
          Promise.resolve(
            page(
              sampleAuditEntry({
                actor: { id: PERSON, email: '<img src=x onerror=alert(1)>@example.com' },
              }),
            ),
          ),
      }),
    );

    expect(await screen.findByText('<img src=x onerror=alert(1)>@example.com')).toBeVisible();
    expect(document.querySelector('img')).toBeNull();
  });

  it('says so when nothing is found', async () => {
    renderPage();
    expect(await screen.findByText('לא נמצאו אירועים.')).toBeVisible();
  });

  describe('the filters', () => {
    it('look only when asked: choosing is not asking', async () => {
      const client = renderPage();
      await screen.findByText('לא נמצאו אירועים.');

      await userEvent.selectOptions(screen.getByLabelText('פעולה'), 'auth.login');
      await userEvent.selectOptions(screen.getByLabelText('תוצאה'), 'failure');
      fireEvent.change(screen.getByLabelText('מתאריך'), { target: { value: '2026-10-01' } });
      expect(client.listAudit).toHaveBeenCalledTimes(1);
      expect(where()).toBe('/admin/audit');
    });

    it('send what was chosen - the last day included whole - and write it in the address', async () => {
      const client = renderPage();
      await screen.findByText('לא נמצאו אירועים.');

      await userEvent.selectOptions(screen.getByLabelText('פעולה'), 'auth.login');
      await userEvent.selectOptions(screen.getByLabelText('תוצאה'), 'failure');
      fireEvent.change(screen.getByLabelText('מתאריך'), { target: { value: '2026-10-01' } });
      fireEvent.change(screen.getByLabelText('עד תאריך (כולל)'), {
        target: { value: '2026-10-14' },
      });
      await userEvent.click(screen.getByRole('button', { name: 'סינון' }));

      await waitFor(() => expect(client.listAudit).toHaveBeenCalledTimes(2));
      expect(client.listAudit).toHaveBeenLastCalledWith({
        action: 'auth.login',
        outcome: 'failure',
        from: day(2026, 10, 1),
        // The API leaves `to` out: the end of the 14th is the start of the 15th.
        to: day(2026, 10, 15),
      });
      expect(where()).toBe(
        '/admin/audit?action=auth.login&outcome=failure&from=2026-10-01&to=2026-10-14',
      );
    });

    it('can name one day as both ends', async () => {
      const client = renderPage();
      await screen.findByText('לא נמצאו אירועים.');

      fireEvent.change(screen.getByLabelText('מתאריך'), { target: { value: '2026-10-14' } });
      fireEvent.change(screen.getByLabelText('עד תאריך (כולל)'), {
        target: { value: '2026-10-14' },
      });
      await userEvent.click(screen.getByRole('button', { name: 'סינון' }));

      await waitFor(() =>
        expect(client.listAudit).toHaveBeenLastCalledWith({
          from: day(2026, 10, 14),
          to: day(2026, 10, 15),
        }),
      );
    });

    it('refuse a range that ends before it starts, say so at the field, and ask for nothing', async () => {
      const client = renderPage();
      await screen.findByText('לא נמצאו אירועים.');

      fireEvent.change(screen.getByLabelText('מתאריך'), { target: { value: '2026-10-14' } });
      fireEvent.change(screen.getByLabelText('עד תאריך (כולל)'), {
        target: { value: '2026-10-01' },
      });
      await userEvent.click(screen.getByRole('button', { name: 'סינון' }));

      const end = screen.getByLabelText('עד תאריך (כולל)');
      expect(end).toHaveAttribute('aria-invalid', 'true');
      expect(end).toHaveAccessibleDescription('תאריך הסיום קודם לתאריך ההתחלה');
      await waitFor(() => expect(end).toHaveFocus());
      expect(client.listAudit).toHaveBeenCalledTimes(1);
      expect(where()).toBe('/admin/audit');

      // Mending it takes the message away.
      fireEvent.change(end, { target: { value: '2026-10-20' } });
      expect(end).not.toHaveAttribute('aria-invalid');
    });

    it('are read from the address, shown in the form, and sent', async () => {
      const client = renderPage(
        createFakeAdminAuditClient(),
        `/admin/audit?action=auth.login&outcome=failure&from=2026-10-01&to=2026-10-14&actor=${PERSON}`,
      );

      await waitFor(() =>
        expect(client.listAudit).toHaveBeenCalledWith({
          action: 'auth.login',
          outcome: 'failure',
          actor: PERSON,
          from: day(2026, 10, 1),
          to: day(2026, 10, 15),
        }),
      );
      expect(screen.getByLabelText('פעולה')).toHaveValue('auth.login');
      expect(screen.getByLabelText('תוצאה')).toHaveValue('failure');
      expect(screen.getByLabelText('מתאריך')).toHaveValue('2026-10-01');
      expect(screen.getByLabelText('עד תאריך (כולל)')).toHaveValue('2026-10-14');
    });

    it('drop what the address says wrongly, without an error', async () => {
      const client = renderPage(
        createFakeAdminAuditClient(),
        `/admin/audit?action=auth.nothing&outcome=maybe&from=2026-02-30&to=soon&actor=zzz&target=${PERSON.toUpperCase()}&page=2`,
      );

      await screen.findByText('לא נמצאו אירועים.');
      expect(client.listAudit).toHaveBeenCalledWith({});
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByLabelText('פעולה')).toHaveValue('');
    });

    // The day after the last day there is begins in year 10000 (UTC) for a viewer west of UTC - a moment the
    // API does not read, so no end - and still in 9999 for one east of it, where it is sent like any other.
    describe.each([
      ['America/Los_Angeles', undefined],
      ['Asia/Jerusalem', '9999-12-31T22:00:00.000Z'],
      ['Pacific/Kiritimati', '9999-12-31T10:00:00.000Z'],
    ])('for the last day there is, seen from %s', (zone, end) => {
      useTimeZone(zone);

      it('send the end only when the day after it has a moment', async () => {
        const client = renderPage(
          createFakeAdminAuditClient(),
          '/admin/audit?from=2026-10-01&to=9999-12-31',
        );
        await screen.findByText('לא נמצאו אירועים.');
        expect(client.listAudit).toHaveBeenCalledWith({
          from: day(2026, 10, 1),
          ...(end === undefined ? {} : { to: end }),
        });
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      });
    });

    it('drop the end when the address has it before the start', async () => {
      const client = renderPage(
        createFakeAdminAuditClient(),
        '/admin/audit?from=2026-10-14&to=2026-10-01',
      );
      await screen.findByText('לא נמצאו אירועים.');
      expect(client.listAudit).toHaveBeenCalledWith({ from: day(2026, 10, 14) });
      expect(screen.getByLabelText('עד תאריך (כולל)')).toHaveValue('');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('can be sent again with the same filters, and then look again', async () => {
      const client = renderPage();
      await screen.findByText('לא נמצאו אירועים.');

      await userEvent.click(screen.getByRole('button', { name: 'סינון' }));
      await waitFor(() => expect(client.listAudit).toHaveBeenCalledTimes(2));
      await userEvent.click(screen.getByRole('button', { name: 'סינון' }));
      await waitFor(() => expect(client.listAudit).toHaveBeenCalledTimes(3));
    });

    it('offer to clear everything only when something is set, and clear it', async () => {
      const client = renderPage();
      await screen.findByText('לא נמצאו אירועים.');
      expect(screen.queryByRole('button', { name: 'ניקוי כל הסינונים' })).not.toBeInTheDocument();

      await userEvent.selectOptions(screen.getByLabelText('תוצאה'), 'failure');
      await userEvent.click(screen.getByRole('button', { name: 'סינון' }));
      await waitFor(() => expect(where()).toBe('/admin/audit?outcome=failure'));

      await userEvent.click(screen.getByRole('button', { name: 'ניקוי כל הסינונים' }));
      await waitFor(() => expect(where()).toBe('/admin/audit'));
      expect(client.listAudit).toHaveBeenLastCalledWith({});
      expect(screen.getByLabelText('תוצאה')).toHaveValue('');
      expect(screen.queryByRole('button', { name: 'ניקוי כל הסינונים' })).not.toBeInTheDocument();
    });

    it('follow the address when it goes back', async () => {
      const client = renderPage();
      await screen.findByText('לא נמצאו אירועים.');
      await userEvent.selectOptions(screen.getByLabelText('תוצאה'), 'failure');
      await userEvent.click(screen.getByRole('button', { name: 'סינון' }));
      await waitFor(() => expect(where()).toBe('/admin/audit?outcome=failure'));

      await userEvent.click(screen.getByRole('button', { name: 'חזרה בהיסטוריה' }));

      await waitFor(() => expect(where()).toBe('/admin/audit'));
      await waitFor(() => expect(screen.getByLabelText('תוצאה')).toHaveValue(''));
      expect(client.listAudit).toHaveBeenLastCalledWith({});
    });

    it('keep the focus on the button that was pressed', async () => {
      renderPage();
      await screen.findByText('לא נמצאו אירועים.');
      await userEvent.selectOptions(screen.getByLabelText('תוצאה'), 'failure');
      const button = screen.getByRole('button', { name: 'סינון' });
      await userEvent.click(button);
      await waitFor(() => expect(where()).toBe('/admin/audit?outcome=failure'));
      expect(button).toHaveFocus();
    });

    it('list every action in words, by area', async () => {
      renderPage();
      const select = await screen.findByLabelText('פעולה');
      const groups = Array.from(select.querySelectorAll('optgroup')).map((group) => group.label);
      expect(groups).toEqual([
        'הרשמה וכניסה',
        'החשבון',
        'בוטים וחשבונות בבורסה',
        'אסטרטגיות',
        'הצעות מסחר',
        'הוראות ממתינות',
        'מסמכים והסכמות',
        'מדריכי חיבור',
        'פניות למפעיל',
        'התראות מ-TradingView',
        'פעולות מפעיל',
      ]);
      expect(within(select).getByRole('option', { name: 'כל הפעולות' })).toBeVisible();
      expect(within(select).getByRole('option', { name: 'החלפת מפתח בורסה' })).toHaveValue(
        'connection.key_replace',
      );
    });
  });

  describe('a person from another page', () => {
    it('is shown as a filter that can be removed, and is kept when the others change', async () => {
      const client = renderPage(createFakeAdminAuditClient(), `/admin/audit?actor=${PERSON}`);
      const item = (await screen.findByText(/רק אירועים בחשבון/)).closest('li')!;
      expect(within(item).getByRole('link', { name: PERSON })).toHaveAttribute(
        'href',
        `/admin/users/${PERSON}`,
      );

      // Changing a field does not drop the person...
      await userEvent.selectOptions(screen.getByLabelText('תוצאה'), 'failure');
      await userEvent.click(screen.getByRole('button', { name: 'סינון' }));
      await waitFor(() => expect(where()).toBe(`/admin/audit?outcome=failure&actor=${PERSON}`));
      expect(client.listAudit).toHaveBeenLastCalledWith({ outcome: 'failure', actor: PERSON });

      // ...removing it does, and only it.
      await userEvent.click(screen.getByRole('button', { name: 'הסרת הסינון' }));
      await waitFor(() => expect(where()).toBe('/admin/audit?outcome=failure'));
      expect(client.listAudit).toHaveBeenLastCalledWith({ outcome: 'failure' });
      expect(screen.queryByText(/רק אירועים בחשבון/)).not.toBeInTheDocument();
    });

    it('can be the person the entries were about: who looked at them', async () => {
      const client = renderPage(createFakeAdminAuditClient(), `/admin/audit?target=${PERSON}`);
      expect(await screen.findByText(/רק אירועים על החשבון/)).toBeVisible();
      await waitFor(() => expect(client.listAudit).toHaveBeenCalledWith({ target: PERSON }));

      await userEvent.click(screen.getByRole('button', { name: 'הסרת הסינון' }));
      await waitFor(() => expect(where()).toBe('/admin/audit'));
    });

    it('can be both at once, each removed on its own', async () => {
      renderPage(createFakeAdminAuditClient(), `/admin/audit?actor=${PERSON}&target=${OTHER}`);
      await screen.findByText(/רק אירועים בחשבון/);
      expect(screen.getAllByRole('button', { name: 'הסרת הסינון' })).toHaveLength(2);
      await userEvent.click(screen.getAllByRole('button', { name: 'הסרת הסינון' })[0]!);
      await waitFor(() => expect(where()).toBe(`/admin/audit?target=${OTHER}`));
    });
  });

  it('shows the spinner, not the old entries, while a new search is out', async () => {
    let release: (value: AuditPage) => void = () => undefined;
    const client = createFakeAdminAuditClient({
      listAudit: (query) =>
        query.outcome === undefined
          ? Promise.resolve(
              page(sampleAuditEntry({ actor: { id: PERSON, email: 'old@example.com' } })),
            )
          : new Promise<AuditPage>((resolve) => {
              release = resolve;
            }),
    });
    renderPage(client);
    await screen.findByRole('link', { name: 'old@example.com' });

    await userEvent.selectOptions(screen.getByLabelText('תוצאה'), 'failure');
    await userEvent.click(screen.getByRole('button', { name: 'סינון' }));

    await waitFor(() => expect(loadingStatus()).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: 'old@example.com' })).not.toBeInTheDocument();
    release(page());
    expect(await screen.findByText('לא נמצאו אירועים.')).toBeVisible();
  });

  it('ignores the answer of a search that is no longer the one on screen', async () => {
    const answers: ((value: AuditPage) => void)[] = [];
    const client = createFakeAdminAuditClient({
      listAudit: (query) =>
        query.outcome === undefined && query.action === undefined && answers.length > 0
          ? Promise.resolve(page())
          : new Promise<AuditPage>((resolve) => {
              answers.push(resolve);
            }),
    });
    renderPage(client);
    await waitFor(() => expect(answers).toHaveLength(1));

    // A second search is made while the first is still out.
    await userEvent.selectOptions(screen.getByLabelText('תוצאה'), 'failure');
    await userEvent.click(screen.getByRole('button', { name: 'סינון' }));
    await waitFor(() => expect(answers).toHaveLength(2));
    answers[1]?.(page(sampleAuditEntry({ actor: { id: PERSON, email: 'fresh@example.com' } })));
    expect(await screen.findByRole('link', { name: 'fresh@example.com' })).toBeVisible();

    // The first one is answered late: nothing of it shows.
    answers[0]?.(page(sampleAuditEntry({ actor: { id: OTHER, email: 'stale@example.com' } })));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('link', { name: 'stale@example.com' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'fresh@example.com' })).toBeVisible();
  });

  describe('more pages', () => {
    it('adds the next page under the first, passes the cursor, keeps the filter, and moves the focus to the first new entry', async () => {
      const cursor = '1780000000000_' + 'a'.repeat(24);
      const client = createFakeAdminAuditClient({
        listAudit: (query) =>
          Promise.resolve(
            query.cursor === undefined
              ? {
                  entries: [
                    sampleAuditEntry({
                      id: '1'.repeat(24),
                      actor: { id: PERSON, email: 'one@example.com' },
                    }),
                  ],
                  nextCursor: cursor,
                }
              : page(
                  sampleAuditEntry({
                    id: '2'.repeat(24),
                    actor: { id: PERSON, email: 'two@example.com' },
                  }),
                ),
          ),
      });
      renderPage(client, '/admin/audit?outcome=failure');
      await screen.findByRole('link', { name: 'one@example.com' });
      expect(screen.getByText('מוצגים 1 אירועים · יש עוד')).toBeVisible();

      await userEvent.click(screen.getByRole('button', { name: 'טעינת עוד אירועים' }));

      expect(await screen.findByRole('link', { name: 'two@example.com' })).toBeVisible();
      expect(client.listAudit).toHaveBeenLastCalledWith({ outcome: 'failure', cursor });
      expect(screen.getByRole('link', { name: 'one@example.com' })).toBeVisible();
      await waitFor(() => expect(document.getElementById(`entry-${'2'.repeat(24)}`)).toHaveFocus());
      expect(screen.queryByRole('button', { name: 'טעינת עוד אירועים' })).not.toBeInTheDocument();
      expect(screen.getByText('מוצגים 2 אירועים')).toBeVisible();
    });

    it('ignores a "load more" that is answered after new filters: no busy button, no announcement, no focus', async () => {
      const answers: ((value: AuditPage) => void)[] = [];
      const client = createFakeAdminAuditClient({
        listAudit: (query) => {
          if (query.cursor !== undefined) {
            return new Promise<AuditPage>((resolve) => {
              answers.push(resolve);
            });
          }
          return Promise.resolve(
            query.outcome === undefined
              ? {
                  entries: [
                    sampleAuditEntry({
                      id: '1'.repeat(24),
                      actor: { id: PERSON, email: 'one@example.com' },
                    }),
                  ],
                  nextCursor: '1780000000000_' + 'a'.repeat(24),
                }
              : {
                  entries: [
                    sampleAuditEntry({
                      id: '3'.repeat(24),
                      actor: { id: PERSON, email: 'fresh@example.com' },
                    }),
                  ],
                  nextCursor: '1780000000000_' + 'c'.repeat(24),
                },
          );
        },
      });
      renderPage(client);
      await screen.findByRole('link', { name: 'one@example.com' });

      await userEvent.click(screen.getByRole('button', { name: 'טעינת עוד אירועים' }));
      await waitFor(() => expect(answers).toHaveLength(1));
      await userEvent.selectOptions(screen.getByLabelText('תוצאה'), 'failure');
      await userEvent.click(screen.getByRole('button', { name: 'סינון' }));
      expect(await screen.findByRole('link', { name: 'fresh@example.com' })).toBeVisible();

      // The new list's own button is not held by the old request...
      const more = screen.getByRole('button', { name: 'טעינת עוד אירועים' });
      expect(more).not.toHaveAttribute('aria-busy');
      expect(more).not.toHaveAttribute('aria-disabled');

      // ...and when the old request is answered at last, nothing of it shows.
      answers[0]?.(
        page(
          sampleAuditEntry({
            id: '2'.repeat(24),
            actor: { id: OTHER, email: 'stale@example.com' },
          }),
        ),
      );
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.queryByRole('link', { name: 'stale@example.com' })).not.toBeInTheDocument();
      expect(document.querySelector('.sr-only[aria-live]')?.textContent ?? '').not.toContain(
        'נטענו עוד',
      );
      expect(document.getElementById(`entry-${'2'.repeat(24)}`)).toBeNull();
    });

    /**
     * A page 1 with a next page, for the search the test is on. Pressing "load more" on the failure search
     * is held until the test lets it go.
     */
    const historyClient = () => {
      const pending: { resolve: (value: AuditPage) => void; reject: (error: unknown) => void }[] =
        [];
      const client = createFakeAdminAuditClient({
        listAudit: (query) => {
          if (query.cursor !== undefined) {
            return new Promise<AuditPage>((resolve, reject) => {
              pending.push({ resolve, reject });
            });
          }
          return Promise.resolve({
            entries: [
              sampleAuditEntry({
                id: (query.outcome === 'failure' ? 'f' : 'a').repeat(24),
                actor: {
                  id: PERSON,
                  email: query.outcome === 'failure' ? 'failed@example.com' : 'all@example.com',
                },
              }),
            ],
            nextCursor: '1780000000000_' + 'a'.repeat(24),
          });
        },
      });
      return { client, pending };
    };

    /** On the failure search with "load more" pressed and not yet answered, then Back to the unfiltered one. */
    const pressLoadMoreThenGoBack = async (client: ReturnType<typeof historyClient>['client']) => {
      renderPage(client);
      await screen.findByRole('link', { name: 'all@example.com' });
      await userEvent.selectOptions(screen.getByLabelText('תוצאה'), 'failure');
      await userEvent.click(screen.getByRole('button', { name: 'סינון' }));
      await screen.findByRole('link', { name: 'failed@example.com' });
      await userEvent.click(screen.getByRole('button', { name: 'טעינת עוד אירועים' }));
      await userEvent.click(screen.getByRole('button', { name: 'חזרה בהיסטוריה' }));
      await screen.findByRole('link', { name: 'all@example.com' });
    };

    it('does not hold the button of the page it goes Back to, whatever becomes of a "load more" left behind', async () => {
      const { client, pending } = historyClient();
      await pressLoadMoreThenGoBack(client);

      const more = screen.getByRole('button', { name: 'טעינת עוד אירועים' });
      expect(more).not.toHaveAttribute('aria-busy');
      expect(more).not.toHaveAttribute('aria-disabled');

      // The one left behind fails: nothing is said over the page it is no longer for.
      pending[0]?.reject(new NetworkError());
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'טעינת עוד אירועים' })).not.toHaveAttribute(
        'aria-busy',
      );
    });

    it('says nothing of, and adds nothing from, a "load more" that is answered after going Back', async () => {
      const { client, pending } = historyClient();
      await pressLoadMoreThenGoBack(client);

      pending[0]?.resolve(
        page(
          sampleAuditEntry({ id: '9'.repeat(24), actor: { id: OTHER, email: 'late@example.com' } }),
        ),
      );
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(screen.queryByRole('link', { name: 'late@example.com' })).not.toBeInTheDocument();
      expect(document.getElementById(`entry-${'9'.repeat(24)}`)).toBeNull();
      expect(document.querySelector('.sr-only[aria-live]')?.textContent ?? '').not.toContain(
        'נטענו עוד',
      );
      expect(screen.getByRole('link', { name: 'all@example.com' })).toBeVisible();
    });

    it('says when the next page could not be loaded, and keeps what is shown', async () => {
      const client = createFakeAdminAuditClient({
        listAudit: (query) =>
          query.cursor === undefined
            ? Promise.resolve({
                entries: [sampleAuditEntry({ actor: { id: PERSON, email: 'one@example.com' } })],
                nextCursor: '1780000000000_' + 'a'.repeat(24),
              })
            : Promise.reject(new NetworkError()),
      });
      renderPage(client);
      await screen.findByRole('link', { name: 'one@example.com' });

      await userEvent.click(screen.getByRole('button', { name: 'טעינת עוד אירועים' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
      expect(screen.getByRole('link', { name: 'one@example.com' })).toBeVisible();
      // And it can be tried again.
      expect(screen.getByRole('button', { name: 'טעינת עוד אירועים' })).toBeVisible();
    });
  });

  it('says what went wrong in Hebrew and never shows the server text', async () => {
    renderPage(
      createFakeAdminAuditClient({
        listAudit: () =>
          Promise.reject(
            new ApiError(403, 'TWO_FACTOR_REQUIRED', 'SERVER SECRET WORDS that must not be shown'),
          ),
      }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'כדי להשתמש בפעולות ניהול יש להפעיל אימות דו-שלבי בחשבון',
    );
    expect(screen.queryByText(/SERVER SECRET/)).not.toBeInTheDocument();
    expect(screen.queryByText('לא נמצאו אירועים.')).not.toBeInTheDocument();
  });

  it('sends a person whose email is not verified to verify it, instead of showing an error', async () => {
    renderPage(
      createFakeAdminAuditClient({
        listAudit: () => Promise.reject(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x')),
      }),
    );

    expect(await screen.findByText('verify first')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('tells a screen reader how many were found, and when none', async () => {
    renderPage(
      createFakeAdminAuditClient({
        listAudit: (query) =>
          Promise.resolve(
            query.outcome === undefined
              ? {
                  entries: [sampleAuditEntry()],
                  nextCursor: '1780000000000_' + 'a'.repeat(24),
                }
              : page(),
          ),
      }),
    );
    expect(await screen.findByText('נמצאו 1 אירועים, ויש עוד')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('תוצאה'), 'success');
    await userEvent.click(screen.getByRole('button', { name: 'סינון' }));

    expect(await screen.findByText('לא נמצאו אירועים')).toBeInTheDocument();
  });

  it('names the filters, so a screen reader can jump to them', async () => {
    renderPage();
    expect(await screen.findByRole('search', { name: 'סינון יומן האבטחה' })).toBeVisible();
    expect(screen.getByRole('group', { name: 'טווח תאריכים' })).toBeVisible();
  });

  it('says that looking is recorded', async () => {
    renderPage();
    expect(await screen.findByText(/כל צפייה ביומן נרשמת ביומן עצמו/)).toBeVisible();
  });
});
