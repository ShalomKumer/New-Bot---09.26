import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { AdminUserList } from '../../../api/adminUsersClient.js';
import { ApiError, NetworkError } from '../../../api/http.js';
import { RequireAdmin } from '../../../components/auth/guards.js';
import { createFakeAdminUsersClient, sampleAdminUser } from '../../../test/fakeAdminUsersClient.js';
import { createFakeAuthClient, sampleUser } from '../../../test/fakeAuthClient.js';
import { loadingStatus } from '../../../test/loading.js';
import { renderApp } from '../../../test/render.js';
import { AdminUsersPage } from './AdminUsersPage.js';

/** Shows where the router is (and what its history entry carries), and can step back and forward. */
const Probe = () => {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output aria-label="where">{`${location.pathname}${location.search}`}</output>
      <output aria-label="carried">{JSON.stringify(location.state)}</output>
      <button type="button" onClick={() => void navigate(-1)}>
        חזרה בהיסטוריה
      </button>
      <button type="button" onClick={() => void navigate(1)}>
        קדימה בהיסטוריה
      </button>
    </>
  );
};

const where = () => screen.getByLabelText('where').textContent;
const carried = () => screen.getByLabelText('carried').textContent;

const renderPage = (client = createFakeAdminUsersClient(), route = '/admin/users') => {
  renderApp(
    <Routes>
      <Route
        path="/admin/users"
        element={
          <>
            <AdminUsersPage />
            <Probe />
          </>
        }
      />
      <Route path="/admin/users/:id" element={<p>one person page</p>} />
    </Routes>,
    { route, adminUsersClient: client },
  );
  return client;
};

const page = (...users: ReturnType<typeof sampleAdminUser>[]): AdminUserList => ({
  users,
  nextCursor: null,
});

describe('AdminUsersPage', () => {
  it('asks for the first page with no filter and shows each person with what matters', async () => {
    const client = createFakeAdminUsersClient({
      listUsers: () =>
        Promise.resolve(
          page(
            sampleAdminUser({
              id: 'a'.repeat(24),
              email: 'dana@example.com',
              displayName: 'דנה כהן',
              botCount: 2,
              twoFactorEnabled: true,
            }),
            sampleAdminUser({
              id: 'b'.repeat(24),
              email: 'old@example.com',
              emailVerified: false,
              legalCurrent: false,
              status: 'closing',
              lastLoginAt: null,
              role: 'admin',
            }),
          ),
        ),
    });
    renderPage(client);

    expect(await screen.findByRole('link', { name: 'dana@example.com' })).toHaveAttribute(
      'href',
      `/admin/users/${'a'.repeat(24)}`,
    );
    expect(client.listUsers).toHaveBeenCalledWith({});
    expect(screen.getByRole('heading', { level: 1, name: 'משתמשים' })).toBeVisible();
    expect(screen.getByText('מוצגים 2 משתמשים')).toBeVisible();

    const first = screen.getByRole('link', { name: 'dana@example.com' }).closest('li')!;
    expect(within(first).getByText('דנה כהן')).toBeVisible();
    // An ordinary account carries no flag but the two-factor one: "active" is the default, not news.
    expect(within(first).queryByText('פעיל')).not.toBeInTheDocument();
    expect(within(first).getByText('אימות דו-שלבי')).toBeVisible();
    expect(within(first).getByText(/2 בוטים/)).toBeVisible();

    const second = screen.getByRole('link', { name: 'old@example.com' }).closest('li')!;
    expect(within(second).getByText('בסגירה')).toBeVisible();
    expect(within(second).getByText('מנהל')).toBeVisible();
    expect(within(second).getByText('אימייל לא מאומת')).toBeVisible();
    expect(within(second).getByText('לא אישר את המסמכים בתוקף')).toBeVisible();
    expect(within(second).getByText(/לא נכנס עדיין/)).toBeVisible();
  });

  it('shows no flags, and no empty list, for an ordinary account', async () => {
    renderPage(
      createFakeAdminUsersClient({
        listUsers: () => Promise.resolve(page(sampleAdminUser({ email: 'ordinary@example.com' }))),
      }),
    );

    const card = (await screen.findByRole('link', { name: 'ordinary@example.com' })).closest('li')!;
    expect(within(card).queryByRole('list')).not.toBeInTheDocument();
    expect(within(card).queryByText('פעיל')).not.toBeInTheDocument();
  });

  it('says so when nobody is found', async () => {
    renderPage();

    expect(await screen.findByText('לא נמצאו משתמשים.')).toBeVisible();
    expect(screen.queryByRole('list', { name: 'המשתמשים' })).not.toBeInTheDocument();
  });

  it('searches on submit with what was typed (trimmed) and the chosen status, and not before', async () => {
    const client = renderPage();
    await screen.findByText('לא נמצאו משתמשים.');

    await userEvent.type(screen.getByLabelText('חיפוש לפי תחילת אימייל או מזהה'), '  dana  ');
    await userEvent.selectOptions(screen.getByLabelText('מצב החשבון'), 'suspended');
    expect(client.listUsers).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole('button', { name: 'חיפוש' }));

    await waitFor(() => expect(client.listUsers).toHaveBeenCalledTimes(2));
    expect(client.listUsers).toHaveBeenLastCalledWith({ q: 'dana', status: 'suspended' });
  });

  it('searches again with Enter in the field', async () => {
    const client = renderPage();
    await screen.findByText('לא נמצאו משתמשים.');

    await userEvent.type(screen.getByLabelText('חיפוש לפי תחילת אימייל או מזהה'), 'x{Enter}');

    await waitFor(() => expect(client.listUsers).toHaveBeenLastCalledWith({ q: 'x' }));
  });

  it('shows the spinner, not the old people, while a new search is out', async () => {
    let answer: (list: AdminUserList) => void = () => undefined;
    const client = createFakeAdminUsersClient({
      listUsers: (query) =>
        query.q === undefined
          ? Promise.resolve(page(sampleAdminUser({ email: 'first@example.com' })))
          : new Promise((resolve) => {
              answer = resolve;
            }),
    });
    renderPage(client);
    await screen.findByRole('link', { name: 'first@example.com' });

    await userEvent.type(screen.getByLabelText('חיפוש לפי תחילת אימייל או מזהה'), 'second');
    await userEvent.click(screen.getByRole('button', { name: 'חיפוש' }));

    await waitFor(() => expect(loadingStatus()).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: 'first@example.com' })).not.toBeInTheDocument();

    answer(page(sampleAdminUser({ email: 'second@example.com' })));
    expect(await screen.findByRole('link', { name: 'second@example.com' })).toBeVisible();
  });

  it('ignores the answer of a search that is no longer the one on screen', async () => {
    const answers: ((list: AdminUserList) => void)[] = [];
    const client = createFakeAdminUsersClient({
      listUsers: () =>
        new Promise((resolve) => {
          answers.push(resolve);
        }),
    });
    renderPage(client);
    await waitFor(() => expect(answers).toHaveLength(1));

    await userEvent.type(screen.getByLabelText('חיפוש לפי תחילת אימייל או מזהה'), 'b');
    await userEvent.click(screen.getByRole('button', { name: 'חיפוש' }));
    await waitFor(() => expect(answers).toHaveLength(2));

    answers[1]?.(page(sampleAdminUser({ email: 'new@example.com' })));
    expect(await screen.findByRole('link', { name: 'new@example.com' })).toBeVisible();
    // The first search answers last: it must not replace the newer one.
    answers[0]?.(page(sampleAdminUser({ email: 'stale@example.com' })));
    await waitFor(() => expect(client.listUsers).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('link', { name: 'stale@example.com' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'new@example.com' })).toBeVisible();
  });

  describe('more people', () => {
    const twoPages = () =>
      createFakeAdminUsersClient({
        listUsers: (query) =>
          Promise.resolve(
            query.cursor === undefined
              ? {
                  users: [sampleAdminUser({ id: 'a'.repeat(24), email: 'one@example.com' })],
                  nextCursor: 'a'.repeat(24),
                }
              : {
                  users: [sampleAdminUser({ id: 'b'.repeat(24), email: 'two@example.com' })],
                  nextCursor: null,
                },
          ),
      });

    it('adds the next page under the first, passes the cursor, and keeps the filter', async () => {
      const client = twoPages();
      renderPage(client);
      expect(await screen.findByText('מוצגים 1 משתמשים · יש עוד')).toBeVisible();

      await userEvent.click(screen.getByRole('button', { name: 'טעינת עוד משתמשים' }));

      expect(await screen.findByRole('link', { name: 'two@example.com' })).toBeVisible();
      expect(screen.getByRole('link', { name: 'one@example.com' })).toBeVisible();
      expect(client.listUsers).toHaveBeenLastCalledWith({ cursor: 'a'.repeat(24) });
      // The last page: no button, and the keyboard stays in the list - on the first new person.
      expect(screen.queryByRole('button', { name: 'טעינת עוד משתמשים' })).not.toBeInTheDocument();
      expect(screen.getByText('מוצגים 2 משתמשים')).toBeVisible();
      await waitFor(() =>
        expect(screen.getByRole('link', { name: 'two@example.com' })).toHaveFocus(),
      );
    });

    it('ignores a "load more" that is answered after a new search: no busy button, no announcement, no focus', async () => {
      const answers: ((list: AdminUserList) => void)[] = [];
      const client = createFakeAdminUsersClient({
        listUsers: (query) => {
          if (query.cursor !== undefined) {
            return new Promise((resolve) => {
              answers.push(resolve);
            });
          }
          return Promise.resolve(
            query.q === undefined
              ? {
                  users: [sampleAdminUser({ id: 'a'.repeat(24), email: 'one@example.com' })],
                  nextCursor: 'a'.repeat(24),
                }
              : {
                  users: [sampleAdminUser({ id: 'c'.repeat(24), email: 'fresh@example.com' })],
                  nextCursor: 'c'.repeat(24),
                },
          );
        },
      });
      renderPage(client);
      await screen.findByRole('link', { name: 'one@example.com' });

      await userEvent.click(screen.getByRole('button', { name: 'טעינת עוד משתמשים' }));
      await waitFor(() => expect(answers).toHaveLength(1));
      await userEvent.type(screen.getByLabelText('חיפוש לפי תחילת אימייל או מזהה'), 'fresh');
      await userEvent.click(screen.getByRole('button', { name: 'חיפוש' }));
      expect(await screen.findByRole('link', { name: 'fresh@example.com' })).toBeVisible();

      // The new list's own button is not held by the old request...
      const more = screen.getByRole('button', { name: 'טעינת עוד משתמשים' });
      expect(more).not.toHaveAttribute('aria-busy');
      expect(more).not.toHaveAttribute('aria-disabled');

      // ...and when the old request is answered at last, nothing of it shows.
      answers[0]?.({
        users: [sampleAdminUser({ id: 'b'.repeat(24), email: 'stale@example.com' })],
        nextCursor: null,
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.queryByRole('link', { name: 'stale@example.com' })).not.toBeInTheDocument();
      expect(document.querySelector('.sr-only[aria-live]')?.textContent ?? '').not.toContain(
        'נטענו עוד',
      );
      expect(screen.getByRole('link', { name: 'fresh@example.com' })).not.toHaveFocus();
    });

    it('says when the next page could not be loaded, and keeps what is shown', async () => {
      const client = createFakeAdminUsersClient({
        listUsers: (query) =>
          query.cursor === undefined
            ? Promise.resolve({
                users: [sampleAdminUser({ email: 'one@example.com' })],
                nextCursor: 'a'.repeat(24),
              })
            : Promise.reject(new NetworkError()),
      });
      renderPage(client);
      await screen.findByRole('link', { name: 'one@example.com' });

      await userEvent.click(screen.getByRole('button', { name: 'טעינת עוד משתמשים' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
      expect(screen.getByRole('link', { name: 'one@example.com' })).toBeVisible();
      // And it can be tried again.
      expect(screen.getByRole('button', { name: 'טעינת עוד משתמשים' })).toBeVisible();
    });
  });

  it('says what went wrong in Hebrew and never shows the server text', async () => {
    const client = createFakeAdminUsersClient({
      listUsers: () =>
        Promise.reject(
          new ApiError(403, 'TWO_FACTOR_REQUIRED', 'SERVER SECRET WORDS that must not be shown'),
        ),
    });
    renderPage(client);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'כדי להשתמש בפעולות ניהול יש להפעיל אימות דו-שלבי בחשבון',
    );
    expect(screen.queryByText(/SERVER SECRET/)).not.toBeInTheDocument();
    expect(screen.queryByText('לא נמצאו משתמשים.')).not.toBeInTheDocument();
  });

  it('sends a person whose email is not verified to verify it, instead of showing an error', async () => {
    const client = createFakeAdminUsersClient({
      listUsers: () => Promise.reject(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x')),
    });
    renderApp(
      <Routes>
        <Route path="/admin/users" element={<AdminUsersPage />} />
        <Route path="/verify-email" element={<p>verify first</p>} />
      </Routes>,
      { route: '/admin/users', adminUsersClient: client },
    );

    expect(await screen.findByText('verify first')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('tells a screen reader how many were found, and when none', async () => {
    const client = createFakeAdminUsersClient({
      listUsers: (query) =>
        Promise.resolve(
          query.q === undefined
            ? {
                users: [sampleAdminUser({ email: 'one@example.com' })],
                nextCursor: 'a'.repeat(24),
              }
            : { users: [], nextCursor: null },
        ),
    });
    renderPage(client);
    expect(await screen.findByText('נמצאו 1 משתמשים, ויש עוד')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('חיפוש לפי תחילת אימייל או מזהה'), 'zzz');
    await userEvent.click(screen.getByRole('button', { name: 'חיפוש' }));

    expect(await screen.findByText('לא נמצאו משתמשים')).toBeInTheDocument();
  });

  it('shows a name that holds markup as the text it is', async () => {
    renderPage(
      createFakeAdminUsersClient({
        listUsers: () =>
          Promise.resolve(
            page(
              sampleAdminUser({
                email: 'markup@example.com',
                displayName: '<img src=x onerror=alert(1)>',
              }),
            ),
          ),
      }),
    );

    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeVisible();
    expect(document.querySelector('img')).toBeNull();
  });

  it('does not search for a text longer than the API takes, says so under the field, and keeps what was pasted', async () => {
    const client = renderPage();
    await screen.findByText('לא נמצאו משתמשים.');
    const field = screen.getByLabelText('חיפוש לפי תחילת אימייל או מזהה');

    await userEvent.click(field);
    await userEvent.paste('x'.repeat(255));
    await userEvent.click(screen.getByRole('button', { name: 'חיפוש' }));

    expect(await screen.findByText('החיפוש ארוך מדי: עד 254 תווים')).toBeVisible();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveFocus();
    expect(field).toHaveValue('x'.repeat(255));
    expect(client.listUsers).toHaveBeenCalledTimes(1);

    // Changing the field takes the mistake of the last try away.
    await userEvent.type(field, 'y');
    expect(screen.queryByText('החיפוש ארוך מדי: עד 254 תווים')).not.toBeInTheDocument();
  });

  it('takes the mistake of a search that was too long away when the address moves under the field (Back)', async () => {
    renderPage();
    await screen.findByText('לא נמצאו משתמשים.');
    const field = screen.getByLabelText('חיפוש לפי תחילת אימייל או מזהה');
    await userEvent.type(field, 'a');
    await userEvent.click(screen.getByRole('button', { name: 'חיפוש' }));
    await userEvent.clear(field);
    await userEvent.click(field);
    await userEvent.paste('x'.repeat(300));
    await userEvent.click(screen.getByRole('button', { name: 'חיפוש' }));
    expect(await screen.findByText('החיפוש ארוך מדי: עד 254 תווים')).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: 'חזרה בהיסטוריה' }));

    // Back is the page as it was before the first search: the field follows the address, and the mistake of the long text goes with it.
    await waitFor(() => expect(field).toHaveValue(''));
    expect(screen.queryByText('החיפוש ארוך מדי: עד 254 תווים')).not.toBeInTheDocument();
    expect(field).not.toHaveAttribute('aria-invalid');
  });

  it('has one filled button, the search, and no character: the operator screens are clean cards (rules 2 and 14)', async () => {
    renderPage();
    await screen.findByText('לא נמצאו משתמשים.');

    const filled = [...document.querySelectorAll('main .bg-cta')];
    expect(filled).toHaveLength(1);
    expect(filled[0]).toHaveTextContent('חיפוש');
    expect(document.querySelector('main [data-or]')).toBeNull();
  });

  it('names the search, so a screen reader can jump to it', async () => {
    renderPage();
    expect(await screen.findByRole('search', { name: 'חיפוש משתמשים' })).toBeVisible();
  });

  describe('the address', () => {
    it('opens already filtered when the address says so, and shows the filters in the form', async () => {
      const client = renderPage(undefined, '/admin/users?legal=pending&status=suspended');

      await waitFor(() =>
        expect(client.listUsers).toHaveBeenCalledWith({ status: 'suspended', legal: 'pending' }),
      );
      expect(screen.getByLabelText('מצב החשבון')).toHaveValue('suspended');
      expect(screen.getByLabelText('מצב המסמכים')).toHaveValue('pending');
    });

    it.each([
      ['a filter that does not exist', '?legal=maybe&status=banned', {}],
      ['an operator object', '?legal[$ne]=pending', {}],
      ['a search in the address, which is not where a search lives', '?q=dana', {}],
      [
        'a filter given twice (the first counts)',
        '?legal=pending&legal=current',
        { legal: 'pending' },
      ],
    ])('reads %s as it should and shows no error', async (_label, search, asked) => {
      const client = renderPage(undefined, `/admin/users${search}`);

      await screen.findByText('לא נמצאו משתמשים.');
      expect(client.listUsers).toHaveBeenCalledTimes(1);
      expect(client.listUsers).toHaveBeenCalledWith(asked);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('keeps the state and the documents in the address - and the typed search out of it', async () => {
      renderPage();
      await screen.findByText('לא נמצאו משתמשים.');

      await userEvent.type(
        screen.getByLabelText('חיפוש לפי תחילת אימייל או מזהה'),
        'private.person@example.com',
      );
      await userEvent.selectOptions(screen.getByLabelText('מצב החשבון'), 'suspended');
      await userEvent.selectOptions(screen.getByLabelText('מצב המסמכים'), 'current');
      await userEvent.click(screen.getByRole('button', { name: 'חיפוש' }));

      await waitFor(() => expect(where()).toBe('/admin/users?status=suspended&legal=current'));
      expect(where()).not.toContain('private');
      // The typed text stays in this browser's history entry, so Back brings it back with its filters.
      expect(JSON.parse(carried() ?? 'null')).toMatchObject({ q: 'private.person@example.com' });
    });

    // The typed text lives in the history entry; another operator going Back to it must not inherit it.
    it('gives a typed search only to the operator who typed it', async () => {
      const own = createFakeAuthClient();
      own.me.mockResolvedValue(
        sampleUser({ id: 'admin-1', role: 'admin', emailVerified: true, twoFactorEnabled: true }),
      );
      const mine = createFakeAdminUsersClient();
      renderApp(
        <Routes>
          <Route element={<RequireAdmin />}>
            <Route path="/admin/users" element={<AdminUsersPage />} />
          </Route>
        </Routes>,
        {
          route: {
            pathname: '/admin/users',
            state: { q: 'private.person@example.com', by: 'admin-1' },
          },
          client: own,
          adminUsersClient: mine,
        },
      );
      await waitFor(() =>
        expect(mine.listUsers).toHaveBeenCalledWith({ q: 'private.person@example.com' }),
      );
      cleanup();

      const other = createFakeAuthClient();
      other.me.mockResolvedValue(
        sampleUser({ id: 'admin-2', role: 'admin', emailVerified: true, twoFactorEnabled: true }),
      );
      const theirs = createFakeAdminUsersClient();
      renderApp(
        <Routes>
          <Route element={<RequireAdmin />}>
            <Route path="/admin/users" element={<AdminUsersPage />} />
          </Route>
        </Routes>,
        {
          route: {
            pathname: '/admin/users',
            state: { q: 'private.person@example.com', by: 'admin-1' },
          },
          client: other,
          adminUsersClient: theirs,
        },
      );
      await waitFor(() => expect(theirs.listUsers).toHaveBeenCalledWith({}));
      expect(screen.getByLabelText('חיפוש לפי תחילת אימייל או מזהה')).toHaveValue('');
    });

    it('asks again when the same filters are submitted again', async () => {
      const client = renderPage(undefined, '/admin/users?legal=pending');
      await waitFor(() => expect(client.listUsers).toHaveBeenCalledTimes(1));

      await userEvent.click(screen.getByRole('button', { name: 'חיפוש' }));

      await waitFor(() => expect(client.listUsers).toHaveBeenCalledTimes(2));
      expect(client.listUsers).toHaveBeenLastCalledWith({ legal: 'pending' });
    });

    it('follows the address back and forward, with the search it was made with', async () => {
      const client = renderPage();
      await screen.findByText('לא נמצאו משתמשים.');
      await userEvent.type(screen.getByLabelText('חיפוש לפי תחילת אימייל או מזהה'), 'dana');
      await userEvent.selectOptions(screen.getByLabelText('מצב המסמכים'), 'pending');
      await userEvent.click(screen.getByRole('button', { name: 'חיפוש' }));
      await waitFor(() =>
        expect(client.listUsers).toHaveBeenLastCalledWith({ q: 'dana', legal: 'pending' }),
      );

      await userEvent.click(screen.getByRole('button', { name: 'חזרה בהיסטוריה' }));
      await waitFor(() => expect(client.listUsers).toHaveBeenLastCalledWith({}));
      expect(screen.getByLabelText('מצב המסמכים')).toHaveValue('');
      expect(screen.getByLabelText('חיפוש לפי תחילת אימייל או מזהה')).toHaveValue('');

      await userEvent.click(screen.getByRole('button', { name: 'קדימה בהיסטוריה' }));
      await waitFor(() =>
        expect(client.listUsers).toHaveBeenLastCalledWith({ q: 'dana', legal: 'pending' }),
      );
      expect(screen.getByLabelText('מצב המסמכים')).toHaveValue('pending');
      expect(screen.getByLabelText('חיפוש לפי תחילת אימייל או מזהה')).toHaveValue('dana');
    });

    /** On the filtered search with "load more" pressed and not yet answered, then Back to the unfiltered one. */
    const historyClient = () => {
      const pending: {
        resolve: (list: AdminUserList) => void;
        reject: (error: unknown) => void;
      }[] = [];
      const client = createFakeAdminUsersClient({
        listUsers: (query) => {
          if (query.cursor !== undefined) {
            return new Promise<AdminUserList>((resolve, reject) => {
              pending.push({ resolve, reject });
            });
          }
          return Promise.resolve({
            users: [
              sampleAdminUser({
                id: (query.legal === 'pending' ? 'f' : 'a').repeat(24),
                email: query.legal === 'pending' ? 'pending@example.com' : 'all@example.com',
              }),
            ],
            nextCursor: 'a'.repeat(24),
          });
        },
      });
      return { client, pending };
    };

    const pressLoadMoreThenGoBack = async (client: ReturnType<typeof historyClient>['client']) => {
      renderPage(client);
      await screen.findByRole('link', { name: 'all@example.com' });
      await userEvent.selectOptions(screen.getByLabelText('מצב המסמכים'), 'pending');
      await userEvent.click(screen.getByRole('button', { name: 'חיפוש' }));
      await screen.findByRole('link', { name: 'pending@example.com' });
      await userEvent.click(screen.getByRole('button', { name: 'טעינת עוד משתמשים' }));
      await userEvent.click(screen.getByRole('button', { name: 'חזרה בהיסטוריה' }));
      await screen.findByRole('link', { name: 'all@example.com' });
    };

    it('does not hold the button of the page it goes Back to, whatever becomes of a "load more" left behind', async () => {
      const { client, pending } = historyClient();
      await pressLoadMoreThenGoBack(client);

      const more = screen.getByRole('button', { name: 'טעינת עוד משתמשים' });
      expect(more).not.toHaveAttribute('aria-busy');
      expect(more).not.toHaveAttribute('aria-disabled');

      pending[0]?.reject(new NetworkError());
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('says nothing of, and adds nothing from, a "load more" that is answered after going Back', async () => {
      const { client, pending } = historyClient();
      await pressLoadMoreThenGoBack(client);

      pending[0]?.resolve(page(sampleAdminUser({ id: '9'.repeat(24), email: 'late@example.com' })));
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(screen.queryByRole('link', { name: 'late@example.com' })).not.toBeInTheDocument();
      expect(document.querySelector('.sr-only[aria-live]')?.textContent ?? '').not.toContain(
        'נטענו עוד',
      );
      expect(screen.getByRole('link', { name: 'all@example.com' })).toBeVisible();
    });
  });

  it('says that looking is recorded, and that the search text is not', async () => {
    renderPage();
    expect(
      await screen.findByText(
        /נרשמת ביומן האבטחה. הטקסט שמוקלד בחיפוש לא נרשם שם, ולא מופיע בכתובת/,
      ),
    ).toBeVisible();
  });
});
