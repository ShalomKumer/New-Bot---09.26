import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createFakeAdminMessagesClient,
  sampleMessage,
  sampleMessagesPage,
} from '../../../test/fakeAdminMessagesClient.js';
import { renderApp } from '../../../test/render.js';
import { stubScreenWidth } from '../../../test/stubScreenWidth.js';
import { AdminMessagesPage } from './AdminMessagesPage.js';

// On a screen 900 px wide or more the inbox is a list of rows beside the open message (docs/design/admin.md, round 3, "The inbox";
// rule 18 of docs/design.md). The other file of this page runs on the narrow layout, where each message is a card.

const ID_A = 'a'.repeat(24);
const ID_B = 'b'.repeat(24);
const ID_C = 'c'.repeat(24);

const PERSON = '507f1f77bcf86cd799439011';

const THREE = [
  sampleMessage({
    id: ID_A,
    topic: 'account',
    message: '\n  שורה ראשונה של הראשונה\nשורה שנייה',
    from: { kind: 'visitor', email: 'first@example.com' },
  }),
  sampleMessage({
    id: ID_B,
    topic: 'other',
    message: 'הטקסט של השנייה',
    from: {
      kind: 'account',
      userId: '507f1f77bcf86cd799439011',
      email: 'acct@example.com',
      emailVerified: true,
    },
  }),
  sampleMessage({
    id: ID_C,
    message: 'הטקסט של השלישית',
    from: { kind: 'account', userId: '507f1f77bcf86cd799439022', email: null, emailVerified: null },
  }),
];

const renderWide = (messages = THREE, route = '/admin/messages', width = 1200) => {
  const client = createFakeAdminMessagesClient({
    listMessages: () => Promise.resolve(sampleMessagesPage(messages)),
    thread: (id) =>
      Promise.resolve({
        ...(messages.find((message) => message.id === id) ?? messages[0]!),
        messages: [],
      }),
  });
  const browser = stubScreenWidth(width);
  renderApp(
    <Routes>
      <Route path="/admin/messages" element={<AdminMessagesPage />} />
      <Route path="/admin/users/:id" element={<p>one person page</p>} />
    </Routes>,
    { route, adminMessagesClient: client },
  );
  return { client, browser };
};

const row = (id: string) => document.getElementById(`message-${id}`)!;
const reader = () => screen.getByRole('complementary');
const live = () => document.querySelector('.sr-only[aria-live]')?.textContent?.trim();

afterEach(() => vi.unstubAllGlobals());

describe('AdminMessagesPage on a wide screen', () => {
  it('shows the messages as rows of buttons, the first one chosen, and the open message in a reader beside them', async () => {
    renderWide();
    await screen.findByRole('list', { name: 'הפניות' });

    expect(row(ID_A)).toHaveAttribute('aria-current', 'true');
    expect(row(ID_A).tagName).toBe('BUTTON');
    expect(row(ID_B)).not.toHaveAttribute('aria-current');
    expect(row(ID_A)).toHaveAttribute('aria-controls', reader().id);
    expect(within(reader()).getByRole('heading', { level: 2 })).toHaveTextContent(
      'החשבון וההתחברות',
    );
    expect(reader()).toHaveAccessibleName(/החשבון וההתחברות/);
    // The whole text is in the reader, as plain text.
    expect(within(reader()).getByText('שורה שנייה')).toBeVisible();
    expect(within(reader()).getByRole('link', { name: 'השב במייל' })).toHaveAttribute(
      'href',
      expect.stringContaining('mailto:first@example.com'),
    );
  });

  it('puts in each row only words: the topic and when, who wrote, the first line that says anything, and the flags', async () => {
    renderWide();
    await screen.findByRole('list', { name: 'הפניות' });

    const first = row(ID_A);
    expect(within(first).getByText('החשבון וההתחברות')).toBeVisible();
    expect(within(first).getByText('כתובת לא מאומתת')).toBeVisible();
    expect(within(first).getByText('first@example.com')).toBeVisible();
    // The blank first line is skipped; the second line of the text is not in the row.
    expect(within(first).getByText('שורה ראשונה של הראשונה')).toBeVisible();
    expect(within(first).queryByText('שורה שנייה')).not.toBeInTheDocument();
    // A row is one button: no link and no second button inside it.
    expect(within(first).queryByRole('link')).not.toBeInTheDocument();
    expect(within(first).queryByRole('button')).not.toBeInTheDocument();
    expect(within(row(ID_B)).getByText('חשבון מאומת')).toBeVisible();
    expect(within(row(ID_C)).getByText('חשבון שנמחק')).toBeVisible();
  });

  it('shows the message that was chosen in the reader, says so aloud, and asks only for its conversation, once', async () => {
    const { client } = renderWide();
    await screen.findByRole('list', { name: 'הפניות' });

    await userEvent.click(row(ID_B));

    expect(row(ID_B)).toHaveAttribute('aria-current', 'true');
    expect(row(ID_A)).not.toHaveAttribute('aria-current');
    expect(await within(reader()).findByText('הטקסט של השנייה')).toBeVisible();
    expect(within(reader()).getByRole('link', { name: 'acct@example.com' })).toHaveAttribute(
      'href',
      '/admin/users/507f1f77bcf86cd799439011',
    );
    await waitFor(() => expect(live()).toBe('הפנייה נפתחה: אחר מאת acct@example.com'));
    expect(client.listMessages).toHaveBeenCalledTimes(1);
    expect(client.markHandled).not.toHaveBeenCalled();
    // A look is recorded in the log each time one is asked for: a visitor's message has no conversation to ask for, so the first message
    // that was chosen when the page opened asked for nothing, and this one asked once.
    expect(client.thread).toHaveBeenCalledTimes(1);
    expect(client.thread).toHaveBeenCalledWith(ID_B);
  });

  it('does not announce the first message that is chosen when the list opens: only how many were found', async () => {
    renderWide();
    await screen.findByRole('list', { name: 'הפניות' });

    await waitFor(() => expect(live()).toBe('נמצאו 3 פניות'));
  });

  it('offers no reply link for an account that is gone, and says so', async () => {
    renderWide();
    await screen.findByRole('list', { name: 'הפניות' });

    await userEvent.click(row(ID_C));

    expect(within(reader()).queryByRole('link', { name: 'השב במייל' })).not.toBeInTheDocument();
    expect(within(reader()).getByText('חשבון שנמחק')).toBeVisible();
    expect(within(reader()).getByText('507f1f77bcf86cd799439022')).toBeVisible();
  });

  describe('marking a message handled from the reader', () => {
    it('asks once, chooses the message that took its place, puts the focus on its row, and says only that it was handled', async () => {
      const { client } = renderWide();
      await screen.findByRole('list', { name: 'הפניות' });

      await userEvent.click(
        within(reader()).getByRole('button', {
          name: /סימון כטופלה: החשבון וההתחברות מאת first@example.com/,
        }),
      );

      await waitFor(() => expect(client.markHandled).toHaveBeenCalledWith(ID_A));
      expect(client.markHandled).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(document.getElementById(`message-${ID_A}`)).toBeNull());
      expect(row(ID_B)).toHaveAttribute('aria-current', 'true');
      await waitFor(() => expect(row(ID_B)).toHaveFocus());
      expect(await within(reader()).findByText('הטקסט של השנייה')).toBeVisible();
      // One announcement: the choice of the next message is not said on top of it (a second replaces the first).
      expect(live()).toBe('הפנייה סומנה כטופלה');
    });

    it('goes to the one before when the last one is handled, and to the heading when the list is empty', async () => {
      renderWide([THREE[0]!, THREE[1]!]);
      await screen.findByRole('list', { name: 'הפניות' });
      await userEvent.click(row(ID_B));

      await userEvent.click(within(reader()).getByRole('button', { name: /סימון כטופלה/ }));
      await waitFor(() => expect(row(ID_A)).toHaveFocus());
      expect(row(ID_A)).toHaveAttribute('aria-current', 'true');

      await userEvent.click(within(reader()).getByRole('button', { name: /סימון כטופלה/ }));
      await waitFor(() =>
        expect(screen.getByRole('heading', { level: 1, name: 'פניות' })).toHaveFocus(),
      );
      expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
      expect(await screen.findByText('אין פניות פתוחות.')).toBeVisible();
    });

    it('keeps the message and says why in the reader when it could not be marked', async () => {
      const client = createFakeAdminMessagesClient({
        listMessages: () => Promise.resolve(sampleMessagesPage(THREE)),
        markHandled: () => Promise.reject(new Error('boom')),
      });
      stubScreenWidth(1200);
      renderApp(<AdminMessagesPage />, { route: '/admin/messages', adminMessagesClient: client });
      await screen.findByRole('list', { name: 'הפניות' });

      await userEvent.click(within(reader()).getByRole('button', { name: /סימון כטופלה/ }));

      expect(await within(reader()).findByRole('alert')).toBeVisible();
      expect(row(ID_A)).toBeInTheDocument();
      expect(row(ID_A)).toHaveAttribute('aria-current', 'true');
    });
  });

  describe('an answer to "mark handled" that comes late', () => {
    /** A client whose first "mark handled" waits until the test lets it go. */
    const slowClient = (more = false) => {
      let release: () => void = () => undefined;
      const client = createFakeAdminMessagesClient({
        listMessages: (query) =>
          Promise.resolve(
            query.cursor === undefined
              ? sampleMessagesPage(more ? THREE.slice(0, 2) : THREE, more ? 'next' : null)
              : sampleMessagesPage([THREE[2]!], null),
          ),
        markHandled: (id) =>
          new Promise((resolve) => {
            release = () =>
              resolve({ id, state: 'handled', handledAt: '2026-10-14T12:00:00.000Z' });
          }),
      });
      stubScreenWidth(1200);
      renderApp(<AdminMessagesPage />, { route: '/admin/messages', adminMessagesClient: client });
      return { client, release: () => act(release) };
    };

    it('does not pull a person who went on to another message back to the next one', async () => {
      const { release } = slowClient();
      await screen.findByRole('list', { name: 'הפניות' });
      await userEvent.click(within(reader()).getByRole('button', { name: /סימון כטופלה/ }));
      // The person goes to the THIRD message; the one that takes the place of the first is the second.
      await userEvent.click(row(ID_C));
      expect(row(ID_C)).toHaveFocus();

      await release();

      await waitFor(() => expect(document.getElementById(`message-${ID_A}`)).toBeNull());
      expect(row(ID_C)).toHaveAttribute('aria-current', 'true');
      expect(row(ID_C)).toHaveFocus();
      expect(within(reader()).getByText('הטקסט של השלישית')).toBeVisible();
    });

    it('does not move the choice either when the focus is nowhere (a click on the page) but another message is the one shown', async () => {
      const { release } = slowClient();
      await screen.findByRole('list', { name: 'הפניות' });
      await userEvent.click(within(reader()).getByRole('button', { name: /סימון כטופלה/ }));
      await userEvent.click(row(ID_C));
      act(() => row(ID_C).blur());
      expect(document.body).toHaveFocus();

      await release();

      await waitFor(() => expect(document.getElementById(`message-${ID_A}`)).toBeNull());
      expect(row(ID_C)).toHaveAttribute('aria-current', 'true');
      expect(within(reader()).getByText('הטקסט של השלישית')).toBeVisible();
    });

    it('chooses the message that took its place in the list as it is when the answer comes, not as it was at the press', async () => {
      const { release } = slowClient(true);
      await screen.findByRole('list', { name: 'הפניות' });
      await userEvent.click(row(ID_B));
      await userEvent.click(within(reader()).getByRole('button', { name: /סימון כטופלה/ }));
      // While the press is out, the next page is added below: the handled message is no longer the last.
      await userEvent.click(screen.getByRole('button', { name: 'טעינת עוד פניות' }));
      await waitFor(() => expect(row(ID_C)).toBeInTheDocument());
      row(ID_B).focus();

      await release();

      await waitFor(() => expect(row(ID_C)).toHaveAttribute('aria-current', 'true'));
      await waitFor(() => expect(row(ID_C)).toHaveFocus());
    });
  });

  it('is made again for the next message: a reply that was being written for one is never sent as the answer to another', async () => {
    const accounts = ['1', '2'].map((n) =>
      sampleMessage({
        id: n.repeat(24),
        topic: n === '1' ? 'bots' : 'other',
        message: `פנייה ${n}`,
        from: { kind: 'account', userId: PERSON, email: `p${n}@example.com`, emailVerified: true },
      }),
    );
    renderWide(accounts);
    await screen.findByRole('list', { name: 'הפניות' });
    await userEvent.type(await within(reader()).findByRole('textbox'), 'טיוטה לראשונה');

    await userEvent.click(row('2'.repeat(24)));

    expect(await within(reader()).findByRole('heading', { level: 2, name: 'אחר' })).toBeVisible();
    expect(await within(reader()).findByRole('textbox')).toHaveValue('');
  });

  it('shows the handled ones with the flag and without the button, and keeps the reader', async () => {
    renderWide(
      [
        sampleMessage({
          id: ID_A,
          state: 'handled',
          handledAt: '2026-10-14T12:00:00.000Z',
        }),
      ],
      '/admin/messages?state=handled',
    );
    await screen.findByRole('list', { name: 'הפניות' });

    // The flag beside the heading, in words and an icon - and the line that says when it was handled.
    expect(within(reader()).getAllByText('טופלה')).toHaveLength(2);
    expect(
      within(reader()).queryByRole('button', { name: /סימון כטופלה/ }),
    ).not.toBeInTheDocument();
    // The moment it was handled, beside the moment it was written.
    expect(reader().querySelectorAll('time')).toHaveLength(2);
  });

  it('is neither sticky nor a scroll box of its own, because it holds a form: a long conversation would put the box out of reach (rule 22)', async () => {
    renderWide([sampleMessage({ id: ID_A, message: 'x\n'.repeat(500) })]);
    await screen.findByRole('list', { name: 'הפניות' });

    expect(reader()).not.toHaveClass('sticky');
    expect(reader().className).not.toMatch(/overflow-y-auto|max-h-/);
    expect(reader()).not.toHaveAttribute('tabindex');
  });

  it('shows what a visitor wrote as text, even when it holds markup or an address', async () => {
    renderWide([
      sampleMessage({
        id: ID_A,
        message: '<img src=x onerror=alert(1)>\nmail me at a@example.com',
      }),
    ]);
    await screen.findByRole('list', { name: 'הפניות' });

    expect(document.querySelector('img')).toBeNull();
    expect(within(reader()).getByText('<img src=x onerror=alert(1)>')).toBeVisible();
    expect(within(reader()).queryByRole('link', { name: /a@example.com/ })).not.toBeInTheDocument();
  });

  it("keeps the keyboard on the same message when the window crosses the width: the reader's button and the row's link", async () => {
    const { browser } = renderWide();
    await screen.findByRole('list', { name: 'הפניות' });
    await userEvent.click(row(ID_B));
    (await within(reader()).findByRole('button', { name: /סימון כטופלה/ })).focus();

    browser.resize(600);
    await waitFor(() => expect(row(ID_B).tagName).toBe('A'));
    expect(row(ID_B)).toHaveFocus();
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();

    browser.resize(1000);
    await waitFor(() => expect(row(ID_B).tagName).toBe('BUTTON'));
    expect(row(ID_B)).toHaveFocus();
    expect(row(ID_B)).toHaveAttribute('aria-current', 'true');
  });

  it('is rows that are links to a page of their own, and no reader and no card, on a phone, with the same messages', async () => {
    const { client } = renderWide(THREE, '/admin/messages', 500);
    await screen.findByRole('list', { name: 'הפניות' });

    expect(row(ID_A).tagName).toBe('A');
    expect(row(ID_A)).toHaveAttribute('href', `/admin/messages/${ID_A}`);
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /סימון כטופלה/ })).not.toBeInTheDocument();
    // A phone opens nothing it was not asked to: no look is recorded for a message nobody opened.
    expect(client.thread).not.toHaveBeenCalled();
  });
});
