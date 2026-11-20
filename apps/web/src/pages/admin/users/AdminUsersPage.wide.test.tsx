import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AdminUserList } from '../../../api/adminUsersClient.js';
import { createFakeAdminUsersClient, sampleAdminUser } from '../../../test/fakeAdminUsersClient.js';
import { renderApp } from '../../../test/render.js';
import { stubScreenWidth } from '../../../test/stubScreenWidth.js';
import { AdminUsersPage } from './AdminUsersPage.js';

// On a screen 900 px wide or more the people are rows of buttons and the chosen person's summary is a panel beside them
// (docs/design/admin.md, round 1, layout 5; rule 18 of docs/design.md). The other file of this page runs on the narrow layout.

const DANA = sampleAdminUser({
  id: 'a'.repeat(24),
  email: 'dana@example.com',
  displayName: 'דנה כהן',
  twoFactorEnabled: true,
  botCount: 2,
});
const RON = sampleAdminUser({
  id: 'b'.repeat(24),
  email: 'ron@example.com',
  displayName: 'רון לוי',
  status: 'suspended',
  emailVerified: false,
  lastLoginAt: null,
});

const twoPeople = (more = false) =>
  createFakeAdminUsersClient({
    listUsers: (query) =>
      Promise.resolve(
        query.cursor === undefined
          ? { users: [DANA, RON], nextCursor: more ? 'b'.repeat(24) : null }
          : {
              users: [sampleAdminUser({ id: 'c'.repeat(24), email: 'new@example.com' })],
              nextCursor: null,
            },
      ),
  });

const renderWide = (client = twoPeople(), width = 1200) => {
  const browser = stubScreenWidth(width);
  renderApp(
    <Routes>
      <Route path="/admin/users" element={<AdminUsersPage />} />
      <Route path="/admin/users/:id" element={<p>one person page</p>} />
    </Routes>,
    { route: '/admin/users', adminUsersClient: client },
  );
  return { client, browser };
};

const row = (email: string) => screen.getByRole('button', { name: new RegExp(email) });
const panel = () => screen.getByRole('complementary');
const live = () => document.querySelector('.sr-only[aria-live]')?.textContent?.trim();

afterEach(() => vi.unstubAllGlobals());

describe('AdminUsersPage on a wide screen', () => {
  it('shows the people as rows of buttons, the first one chosen, and its summary in a panel beside them', async () => {
    renderWide();

    expect(await screen.findByRole('button', { name: /dana@example.com/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(row('ron@example.com')).not.toHaveAttribute('aria-current');
    // A row is a button and not a link: choosing is not going to the person.
    expect(screen.queryByRole('link', { name: 'dana@example.com' })).not.toBeInTheDocument();
    expect(
      within(panel()).getByRole('heading', { level: 2, name: 'dana@example.com' }),
    ).toBeVisible();
    expect(within(panel()).getByText('דנה כהן')).toBeVisible();
    expect(
      within(panel()).getByText('מצב החשבון', { selector: 'dt' }).nextElementSibling,
    ).toHaveTextContent('פעיל');
    expect(
      within(panel()).getByText('בוטים', { selector: 'dt' }).nextElementSibling,
    ).toHaveTextContent('2');
  });

  it('says which panel each row controls, and the panel is named by its own heading', async () => {
    renderWide();
    await screen.findByRole('button', { name: /dana@example.com/ });

    const controlled = row('dana@example.com').getAttribute('aria-controls');
    expect(controlled).not.toBeNull();
    expect(panel()).toHaveAttribute('id', controlled);
    expect(row('ron@example.com')).toHaveAttribute('aria-controls', controlled);
    expect(panel()).toHaveAccessibleName('dana@example.com');
  });

  it('puts the flags that are out of the ordinary in the row, as words', async () => {
    renderWide();
    await screen.findByRole('button', { name: /ron@example.com/ });

    expect(within(row('ron@example.com')).getByText('מושעה')).toBeVisible();
    expect(within(row('ron@example.com')).getByText('אימייל לא מאומת')).toBeVisible();
    expect(within(row('dana@example.com')).queryByText('מושעה')).not.toBeInTheDocument();
    expect(within(row('dana@example.com')).getByText('אימות דו-שלבי')).toBeVisible();
  });

  it('moves the panel to the person who was chosen, says so aloud, and asks the server for nothing', async () => {
    const { client } = renderWide();
    await screen.findByRole('button', { name: /dana@example.com/ });
    expect(client.listUsers).toHaveBeenCalledTimes(1);

    await userEvent.click(row('ron@example.com'));

    expect(row('ron@example.com')).toHaveAttribute('aria-current', 'true');
    expect(row('dana@example.com')).not.toHaveAttribute('aria-current');
    expect(
      within(panel()).getByRole('heading', { level: 2, name: 'ron@example.com' }),
    ).toBeVisible();
    expect(within(panel()).getByText('מושעה', { selector: 'dd' })).toBeVisible();
    await waitFor(() => expect(live()).toBe('נבחר: ron@example.com'));
    // Choosing is not a look at the person (and so not recorded): nothing but the list was asked for.
    expect(client.listUsers).toHaveBeenCalledTimes(1);
    expect(client.getUser).not.toHaveBeenCalled();
  });

  it('chooses with the keyboard too, and keeps the focus on the row that was chosen', async () => {
    renderWide();
    await screen.findByRole('button', { name: /dana@example.com/ });

    row('ron@example.com').focus();
    await userEvent.keyboard('{Enter}');

    expect(row('ron@example.com')).toHaveAttribute('aria-current', 'true');
    expect(row('ron@example.com')).toHaveFocus();
  });

  it('does not announce the first row that is chosen when the list opens: only how many were found', async () => {
    renderWide();

    await screen.findByRole('button', { name: /dana@example.com/ });
    await waitFor(() => expect(live()).toBe('נמצאו 2 משתמשים'));
    expect(live()).not.toContain('נבחר');
  });

  it('says in the panel that opening it is not recorded, and that the whole page is', async () => {
    renderWide();
    await screen.findByRole('button', { name: /dana@example.com/ });

    expect(
      within(panel()).getByText(/אין בו צפייה שנרשמת. הדף המלא מוסיף הסכמות, בוטים ואירועי אבטחה/),
    ).toBeVisible();
    expect(within(panel()).getByRole('link', { name: 'לדף המלא' })).toHaveAttribute(
      'href',
      `/admin/users/${'a'.repeat(24)}`,
    );
  });

  it('keeps the keyboard in the list after "load more": on the first new row, which is not chosen by it', async () => {
    renderWide(twoPeople(true));
    await screen.findByRole('button', { name: /dana@example.com/ });

    await userEvent.click(screen.getByRole('button', { name: 'טעינת עוד משתמשים' }));

    await waitFor(() => expect(row('new@example.com')).toHaveFocus());
    expect(row('dana@example.com')).toHaveAttribute('aria-current', 'true');
    expect(row('new@example.com')).not.toHaveAttribute('aria-current');
  });

  it('shows the first person of a new list when the chosen one is not in it, never an empty panel', async () => {
    const client = createFakeAdminUsersClient({
      listUsers: (query): Promise<AdminUserList> =>
        Promise.resolve({
          users:
            query.q === undefined ? [DANA, RON] : [sampleAdminUser({ email: 'only@example.com' })],
          nextCursor: null,
        }),
    });
    renderWide(client);
    await screen.findByRole('button', { name: /dana@example.com/ });
    await userEvent.click(row('ron@example.com'));

    await userEvent.type(screen.getByLabelText('חיפוש לפי תחילת אימייל או מזהה'), 'only');
    await userEvent.click(screen.getByRole('button', { name: 'חיפוש' }));

    expect(await screen.findByRole('button', { name: /only@example.com/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(
      within(panel()).getByRole('heading', { level: 2, name: 'only@example.com' }),
    ).toBeVisible();
  });

  it('draws no panel when nobody is found', async () => {
    renderWide(
      createFakeAdminUsersClient({
        listUsers: () => Promise.resolve({ users: [], nextCursor: null }),
      }),
    );

    expect(await screen.findByText('לא נמצאו משתמשים.')).toBeVisible();
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  describe('crossing the width of the window', () => {
    it('becomes links and no panel on a phone, and rows of buttons with a panel again, with the same people', async () => {
      const { browser } = renderWide();
      await screen.findByRole('button', { name: /dana@example.com/ });

      browser.resize(600);
      expect(await screen.findByRole('link', { name: 'dana@example.com' })).toBeVisible();
      expect(screen.getByRole('link', { name: 'ron@example.com' })).toBeVisible();
      expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /dana@example.com/ })).not.toBeInTheDocument();

      browser.resize(1000);
      expect(await screen.findByRole('button', { name: /ron@example.com/ })).toBeVisible();
      expect(panel()).toBeVisible();
    });

    it('keeps the keyboard on the person whose panel it was in, when the window crosses the width', async () => {
      const { browser } = renderWide();
      await screen.findByRole('button', { name: /dana@example.com/ });
      await userEvent.click(row('ron@example.com'));
      within(panel()).getByRole('link', { name: 'לדף המלא' }).focus();

      browser.resize(600);

      expect(await screen.findByRole('link', { name: 'ron@example.com' })).toHaveFocus();
    });

    it('keeps the keyboard on the same person when the window crosses the width, both ways', async () => {
      const { browser } = renderWide();
      await screen.findByRole('button', { name: /dana@example.com/ });
      await userEvent.click(row('ron@example.com'));
      row('ron@example.com').focus();

      browser.resize(600);
      expect(await screen.findByRole('link', { name: 'ron@example.com' })).toHaveFocus();

      browser.resize(1000);
      expect(await screen.findByRole('button', { name: /ron@example.com/ })).toHaveFocus();
      // The person chosen before the switch is still the one that is shown.
      expect(row('ron@example.com')).toHaveAttribute('aria-current', 'true');
    });
  });
});
