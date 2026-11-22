import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { AdminThread } from '../../../api/adminMessagesClient.js';
import { ApiError, NetworkError } from '../../../api/http.js';
import { expectUnavailable } from '../../../test/availability.js';
import {
  createFakeAdminMessagesClient,
  sampleAdminThread,
  sampleMessagesPage,
  sampleMessage,
} from '../../../test/fakeAdminMessagesClient.js';
import { createFakeAuthClient, sampleUser } from '../../../test/fakeAuthClient.js';
import { renderApp } from '../../../test/render.js';
import { AdminMessagesPage } from './AdminMessagesPage.js';
import { AdminThreadPage } from './AdminThreadPage.js';

// One message of the inbox on a page of its own - what a phone opens from the list (docs/design/support-thread.md, round 2, "The phone").

const ID = 'a'.repeat(24);
const PERSON = '507f1f77bcf86cd799439011';

const announcement = () => document.querySelector('.sr-only[aria-live]');

/** An account's message with a conversation: the person wrote, and has not been answered. */
const conversation = (overrides: Partial<AdminThread> = {}): AdminThread =>
  sampleAdminThread({
    id: ID,
    topic: 'exchange',
    message: 'המפתח שלי נדחה',
    at: '2026-10-12T09:30:00.000Z',
    lastAt: '2026-10-12T09:30:00.000Z',
    from: { kind: 'account', userId: PERSON, email: 'dana@example.com', emailVerified: true },
    messages: [],
    ...overrides,
  });

const admin = () => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(
    sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
  );
  return client;
};

const renderPage = (
  thread: AdminThread = conversation(),
  overrides: Parameters<typeof createFakeAdminMessagesClient>[0] = {},
  route = `/admin/messages/${ID}`,
) => {
  const adminMessagesClient = createFakeAdminMessagesClient({
    thread: () => Promise.resolve(thread),
    listMessages: () => Promise.resolve(sampleMessagesPage([sampleMessage({ id: ID })])),
    ...overrides,
  });
  renderApp(
    <Routes>
      <Route path="/admin/messages" element={<AdminMessagesPage />} />
      <Route path="/admin/messages/:id" element={<AdminThreadPage />} />
      <Route path="/admin/users/:id" element={<p>one person page</p>} />
    </Routes>,
    { route, adminMessagesClient, client: admin() },
  );
  return adminMessagesClient;
};

const field = () => screen.getByRole('textbox', { name: 'תשובה ללקוח' });
const send = () => screen.getByRole('button', { name: 'שליחת תשובה' });
const mark = () => screen.getByRole('button', { name: /סימון כטופלה/ });

describe('AdminThreadPage - the message and its conversation', () => {
  it('opens the conversation once: that look is recorded in the log before it is shown, so it is asked for one time', async () => {
    const client = renderPage();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'חיבור לבורסה ומפתחות' }),
    ).toBeVisible();
    expect(client.thread).toHaveBeenCalledTimes(1);
    expect(client.thread).toHaveBeenCalledWith(ID);
  });

  it('takes the focus on its heading once it is there, and is a labelled region named by it', async () => {
    renderPage();

    const heading = await screen.findByRole('heading', { level: 1, name: 'חיבור לבורסה ומפתחות' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.getByRole('region', { name: 'חיבור לבורסה ומפתחות' })).toHaveAttribute(
      'aria-labelledby',
      heading.id,
    );
  });

  it('shows who wrote, with a link to the person, and the conversation in words: "הלקוח" and "התמיכה", never a name', async () => {
    renderPage(
      conversation({
        messages: [{ by: 'support', text: 'מחקו וצרו מפתח חדש', at: '2026-10-12T11:00:00.000Z' }],
        lastAt: '2026-10-12T11:00:00.000Z',
        lastReplyBy: 'support',
      }),
    );

    expect(await screen.findByRole('link', { name: 'dana@example.com' })).toHaveAttribute(
      'href',
      `/admin/users/${PERSON}`,
    );
    const entries = screen.getByRole('list', { name: 'ההודעות בפנייה' });
    const items = within(entries).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0] as HTMLElement).getByText('הלקוח')).toBeInTheDocument();
    expect(within(items[0] as HTMLElement).getByText('המפתח שלי נדחה')).toBeInTheDocument();
    expect(within(items[1] as HTMLElement).getByText('התמיכה')).toBeInTheDocument();
    expect(screen.getByText(/הודעות/)).toHaveTextContent(/2\s+הודעות/);
  });

  it('says it waits for the support while the person wrote last', async () => {
    renderPage();

    expect(await screen.findByText('ממתינה לתשובה שלכם')).toBeVisible();
  });

  it('shows "waiting for the person" once the support has written last', async () => {
    renderPage(
      conversation({
        lastReplyBy: 'support',
        lastAt: '2026-10-12T11:00:00.000Z',
        messages: [{ by: 'support', text: 'תשובה', at: '2026-10-12T11:00:00.000Z' }],
      }),
    );

    expect(await screen.findByText('ממתינה ללקוח')).toBeVisible();
  });

  it('shows "reopened" while the message that opened it again is the last one', async () => {
    renderPage(
      conversation({
        lastReplyBy: 'person',
        lastAt: '2026-10-13T10:00:00.000Z',
        reopenedAt: '2026-10-13T10:00:00.000Z',
        messages: [{ by: 'person', text: 'שאלה נוספת', at: '2026-10-13T10:00:00.000Z' }],
      }),
    );

    expect(await screen.findByText('נפתחה מחדש')).toBeVisible();
  });

  it('shows the text of a visitor’s message as text: never markup, never a link, each line with a direction of its own', async () => {
    const lines = [
      '<img src=x onerror=alert(1)>',
      'שורה שנייה https://example.com/x <b>תגית</b>',
      '',
      'abc after an empty line',
    ];
    renderPage(
      conversation({
        message: lines.join('\n'),
        from: { kind: 'visitor', email: 'typed@example.com' },
      }),
    );

    const paragraph = (await screen.findByText(/שורה שנייה/)).parentElement as HTMLElement;
    expect(Array.from(paragraph.children).map((span) => span.textContent)).toEqual(lines);
    for (const span of Array.from(paragraph.children)) expect(span).toHaveAttribute('dir', 'auto');
    expect(paragraph.querySelector('img, b, a')).toBeNull();
    expect(paragraph).toHaveClass('whitespace-pre-wrap');
  });

  it('keeps a blank line as a gap and drops the carriage return of a Windows line break', async () => {
    renderPage(
      conversation({
        message: 'ראשונה בתיבה\r\n\r\nשלישית בתיבה',
        from: { kind: 'visitor', email: 'typed@example.com' },
      }),
    );

    const spans = Array.from(
      ((await screen.findByText('ראשונה בתיבה')).parentElement as HTMLElement).children,
    );
    expect(spans.map((span) => span.textContent)).toEqual(['ראשונה בתיבה', '', 'שלישית בתיבה']);
    expect(spans[1]).toHaveClass('min-h-7');
  });

  describe('a visitor’s message: no conversation', () => {
    const visitor = () =>
      conversation({ from: { kind: 'visitor', email: 'typed@example.com' }, messages: [] });

    it('says the address is not proven, keeps the reply by mail and says why there is no box: the answer is by mail', async () => {
      renderPage(visitor());

      expect(await screen.findByText('כתובת לא מאומתת')).toBeVisible();
      expect(screen.getByRole('link', { name: 'השב במייל' })).toHaveAttribute(
        'href',
        `mailto:typed@example.com?subject=${encodeURIComponent('בנוגע לפנייה שלך')}`,
      );
      expect(screen.getByText(/מבקר בלי חשבון: אין לו שיחה באתר/)).toBeVisible();
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
      expect(screen.queryByText(/הודעות/)).not.toBeInTheDocument();
    });

    it('has no flag of whose turn it is', async () => {
      renderPage(visitor());

      await screen.findByText('כתובת לא מאומתת');
      expect(screen.queryByText(/ממתינה/)).not.toBeInTheDocument();
    });
  });

  it('shows an account that is gone as such, with its id, and offers neither a box nor a reply by mail', async () => {
    renderPage(
      conversation({ from: { kind: 'account', userId: PERSON, email: null, emailVerified: null } }),
    );

    expect(await screen.findByText('חשבון שנמחק')).toBeVisible();
    expect(screen.getByText(PERSON)).toBeVisible();
    expect(screen.queryByRole('link', { name: 'השב במייל' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('says the same words for a message that is not there as the inbox does, and offers nothing to write in', async () => {
    renderPage(conversation(), {
      thread: () => Promise.reject(new ApiError(404, 'NOT_FOUND', 'x')),
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('הפריט לא נמצא');
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });

  // Decided by the user on 2026-11-22: the operator's pages have no character, except in the card of their own load error.
  it('has sad Or only inside the card of its load error, with the back link and the heading kept', async () => {
    renderPage(conversation(), { thread: () => Promise.reject(new NetworkError()) });

    await screen.findByRole('alert');
    const peeks = document.querySelectorAll('main [data-or="peek"]');
    expect(peeks).toHaveLength(1);
    expect(peeks[0]?.closest('[data-load-error]')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'לכל הפניות' })).toBeVisible();
  });

  it('says why it could not load and tries again, which asks once more', async () => {
    const answers: (() => Promise<AdminThread>)[] = [
      () => Promise.reject(new NetworkError()),
      () => Promise.resolve(conversation()),
    ];
    const client = renderPage(conversation(), {
      thread: () => (answers.shift() ?? (() => Promise.resolve(conversation())))(),
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
    await userEvent.click(screen.getByRole('button', { name: 'נסו שוב' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'חיבור לבורסה ומפתחות' }),
    ).toBeVisible();
    expect(client.thread).toHaveBeenCalledTimes(2);
  });
});

describe('AdminThreadPage - the reply', () => {
  it('has one filled button, "שליחת תשובה", and "סימון כטופלה" as an outline after the box', async () => {
    renderPage();

    await screen.findByRole('form', { name: 'תשובה ללקוח' });
    expect(send().className).toMatch(/bg-cta/);
    expect(mark().className).not.toMatch(/bg-cta/);
    expect(send().compareDocumentPosition(mark()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('says that the person will see "התמיכה", the limit, that it is text only, and that the log records it before it is sent', async () => {
    renderPage();

    await screen.findByRole('form', { name: 'תשובה ללקוח' });
    expect(field()).not.toHaveAttribute('maxlength');
    expect(field()).toHaveAccessibleDescription(
      /עד 2,000 תווים\. הלקוח יראה את התשובה כ"התמיכה", בלי שמכם/,
    );
    const box = screen.getByRole('form', { name: 'תשובה ללקוח' });
    expect(box).toHaveTextContent('טקסט בלבד: בלי קישורים ובלי קבצים');
    expect(box).toHaveTextContent(
      'התשובה נרשמת ביומן האבטחה לפני שהיא נשלחת. אם הרישום נכשל, היא לא נשלחת.',
    );
  });

  it('sends the reply, adds it as the support’s, empties the box, says so, and the conversation waits for the person', async () => {
    const client = renderPage();
    await screen.findByRole('form', { name: 'תשובה ללקוח' });
    await userEvent.type(field(), 'נשלח לך קישור חדש');
    const waitingBefore = client.waitingCount.mock.calls.length;

    await userEvent.click(send());

    await waitFor(() => expect(client.reply).toHaveBeenCalledWith(ID, 'נשלח לך קישור חדש'));
    const entries = screen.getByRole('list', { name: 'ההודעות בפנייה' });
    await waitFor(() => expect(within(entries).getAllByRole('listitem')).toHaveLength(2));
    expect(within(entries).getByText('התמיכה')).toBeInTheDocument();
    expect(within(entries).getByText('נשלח לך קישור חדש')).toBeInTheDocument();
    expect(field()).toHaveValue('');
    expect(await screen.findByText('ממתינה ללקוח')).toBeVisible();
    expect(announcement()).toHaveTextContent('התשובה נשלחה');
    // The bar's number is asked again: nobody waits for the support in this one now.
    await waitFor(() =>
      expect(client.waitingCount.mock.calls.length).toBeGreaterThan(waitingBefore),
    );
  });

  it('does not send a reply that is a key-shaped text, and says so in the operator’s words', async () => {
    const client = renderPage();
    await screen.findByRole('form', { name: 'תשובה ללקוח' });
    await userEvent.click(field());
    await userEvent.paste(`הנה ${'aB3'.repeat(12)}`);

    await userEvent.click(send());

    expect(field()).toHaveAccessibleDescription(/בתשובה יש רצף שנראה כמו מפתח/);
    expect(client.reply).not.toHaveBeenCalled();
  });

  it('keeps the text and says the reply was not sent when it could not be recorded in the log', async () => {
    renderPage(conversation(), {
      reply: () => Promise.reject(new ApiError(503, 'REPLY_NOT_RECORDED', 'x')),
    });
    await screen.findByRole('form', { name: 'תשובה ללקוח' });
    await userEvent.type(field(), 'שלום');

    await userEvent.click(send());

    expect(await screen.findByRole('alert')).toHaveTextContent(/יומן האבטחה/);
    expect(field()).toHaveValue('שלום');
    expect(field()).toHaveFocus();
    expect(
      within(screen.getByRole('list', { name: 'ההודעות בפנייה' })).getAllByRole('listitem'),
    ).toHaveLength(1);
  });

  it('says the conversation was closed meanwhile, and asks for it again so the note and the box match what is true', async () => {
    const closed = conversation({ state: 'handled', handledAt: '2026-10-14T12:00:00.000Z' });
    const answers = [conversation(), closed];
    const client = renderPage(conversation(), {
      thread: () => Promise.resolve(answers.shift() ?? closed),
      reply: () => Promise.reject(new ApiError(409, 'CONTACT_THREAD_CLOSED', 'x')),
    });
    await screen.findByRole('form', { name: 'תשובה ללקוח' });
    await userEvent.type(field(), 'שלום');

    await userEvent.click(send());

    expect(
      await screen.findByText('הפנייה טופלה. אם הלקוח יכתוב שוב, היא תיפתח מחדש.'),
    ).toBeVisible();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(client.thread).toHaveBeenCalledTimes(2);
  });

  it('sends only once for a double press', async () => {
    let finish: () => void = () => undefined;
    const client = renderPage(conversation(), {
      reply: (_id, text) =>
        new Promise((resolve) => {
          finish = () =>
            resolve({
              message: { by: 'support', text, at: '2026-10-14T12:00:00.000Z' },
              state: 'open',
            });
        }),
    });
    await screen.findByRole('form', { name: 'תשובה ללקוח' });
    await userEvent.type(field(), 'שלום');

    await userEvent.click(send());
    await userEvent.click(send());

    expect(client.reply).toHaveBeenCalledTimes(1);
    await act(async () => finish());
  });
});

describe('AdminThreadPage - marking the message handled', () => {
  it('keeps the operator on the page: the box goes, the note says the next message opens it again, the focus goes to the heading', async () => {
    const client = renderPage();
    await screen.findByRole('form', { name: 'תשובה ללקוח' });

    await userEvent.click(mark());

    await waitFor(() => expect(client.markHandled).toHaveBeenCalledWith(ID));
    expect(
      await screen.findByText('הפנייה טופלה. אם הלקוח יכתוב שוב, היא תיפתח מחדש.'),
    ).toBeVisible();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /סימון כטופלה/ })).not.toBeInTheDocument();
    expect(screen.getAllByText('טופלה').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { level: 1, name: 'חיבור לבורסה ומפתחות' })).toHaveFocus();
    expect(announcement()).toHaveTextContent('הפנייה סומנה כטופלה');
  });

  it('gives the button a name of its own: the topic and who wrote', async () => {
    renderPage();
    await screen.findByRole('form', { name: 'תשובה ללקוח' });

    expect(mark()).toHaveAccessibleName('סימון כטופלה: חיבור לבורסה ומפתחות מאת dana@example.com');
  });

  it('holds the button while it works and presses once however many clicks', async () => {
    let finish: () => void = () => undefined;
    const client = renderPage(conversation(), {
      markHandled: (id) =>
        new Promise((resolve) => {
          finish = () => resolve({ id, state: 'handled', handledAt: '2026-10-14T12:00:00.000Z' });
        }),
    });
    await screen.findByRole('form', { name: 'תשובה ללקוח' });

    await userEvent.click(mark());
    await userEvent.click(mark());

    expectUnavailable(mark());
    expect(client.markHandled).toHaveBeenCalledTimes(1);
    await act(async () => finish());
  });

  it('keeps the message open, says why in the page’s words, and lets the press be tried again', async () => {
    const client = renderPage(conversation(), {});
    client.markHandled.mockRejectedValueOnce(new NetworkError());
    await screen.findByRole('form', { name: 'תשובה ללקוח' });

    await userEvent.click(mark());

    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
    expect(screen.getByRole('textbox', { name: 'תשובה ללקוח' })).toBeInTheDocument();
    await userEvent.click(mark());
    expect(
      await screen.findByText('הפנייה טופלה. אם הלקוח יכתוב שוב, היא תיפתח מחדש.'),
    ).toBeVisible();
    expect(client.markHandled).toHaveBeenCalledTimes(2);
  });

  it('says a visitor’s message was handled without a box to take away', async () => {
    const client = renderPage(
      conversation({ from: { kind: 'visitor', email: 'typed@example.com' } }),
    );
    await userEvent.click(await screen.findByRole('button', { name: /סימון כטופלה/ }));

    await waitFor(() => expect(client.markHandled).toHaveBeenCalledWith(ID));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /סימון כטופלה/ })).not.toBeInTheDocument(),
    );
    expect(screen.queryByText(/היא תיפתח מחדש/)).not.toBeInTheDocument();
  });
});

describe('AdminThreadPage - the way back', () => {
  it('leads to the open ones and gives the focus to the row of this message, not to the page’s title', async () => {
    renderPage();
    await screen.findByRole('form', { name: 'תשובה ללקוח' });

    await userEvent.click(screen.getByRole('link', { name: 'לכל הפניות' }));

    const row = await screen.findByRole('link', { name: /חיבור לבורסה|החשבון וההתחברות/ });
    await waitFor(() => expect(row).toHaveFocus());
    expect(screen.getByRole('heading', { level: 1, name: 'פניות' })).not.toHaveFocus();
  });

  it('leads to the handled ones once this message is handled, where it now is', async () => {
    renderPage();
    await screen.findByRole('form', { name: 'תשובה ללקוח' });
    await userEvent.click(mark());
    await screen.findByText(/היא תיפתח מחדש/);

    expect(screen.getByRole('link', { name: 'לכל הפניות' })).toHaveAttribute(
      'href',
      '/admin/messages?state=handled',
    );
  });
});

describe('AdminThreadPage - while it loads', () => {
  it('is titled "פניות" with the way back above', async () => {
    renderPage(conversation(), { thread: () => new Promise(() => undefined) });

    expect(await screen.findByRole('heading', { level: 1, name: 'פניות' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'לכל הפניות' })).toHaveAttribute(
      'href',
      '/admin/messages',
    );
  });
});
