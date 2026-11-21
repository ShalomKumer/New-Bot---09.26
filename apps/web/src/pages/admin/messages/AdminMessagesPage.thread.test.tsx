import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AdminMessage, AdminThread } from '../../../api/adminMessagesClient.js';
import { ApiError } from '../../../api/http.js';
import {
  createFakeAdminMessagesClient,
  sampleMessage,
  sampleMessagesPage,
} from '../../../test/fakeAdminMessagesClient.js';
import { createFakeAuthClient, sampleUser } from '../../../test/fakeAuthClient.js';
import { renderApp } from '../../../test/render.js';
import { stubScreenWidth } from '../../../test/stubScreenWidth.js';
import { AdminMessagesPage } from './AdminMessagesPage.js';

// The conversation inside the reader beside the list (docs/design/support-thread.md, round 2): what is asked for and when, the box, and
// what a reply changes in the list. The other files of this page run the list itself and the page of one message.

const ID_A = 'a'.repeat(24);
const ID_B = 'b'.repeat(24);
const ID_C = 'c'.repeat(24);
const PERSON = '507f1f77bcf86cd799439011';

const account = (id: string, email: string, overrides: Partial<AdminMessage> = {}): AdminMessage =>
  sampleMessage({
    id,
    topic: 'bots',
    message: `הפנייה של ${email}`,
    from: { kind: 'account', userId: PERSON, email, emailVerified: true },
    ...overrides,
  });

const ACCOUNTS = [
  account(ID_A, 'a@example.com'),
  account(ID_B, 'b@example.com', { topic: 'other' }),
  account(ID_C, 'c@example.com', { topic: 'privacy' }),
];

afterEach(() => vi.unstubAllGlobals());

const admin = () => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(
    sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
  );
  return client;
};

const renderWide = (
  messages: readonly AdminMessage[] = ACCOUNTS,
  overrides: Parameters<typeof createFakeAdminMessagesClient>[0] = {},
  width = 1200,
) => {
  const client = createFakeAdminMessagesClient({
    listMessages: () => Promise.resolve(sampleMessagesPage(messages)),
    thread: (id) =>
      Promise.resolve({
        ...(messages.find((message) => message.id === id) ?? messages[0]!),
        messages: [],
      }),
    ...overrides,
  });
  const browser = stubScreenWidth(width);
  renderApp(
    <Routes>
      <Route path="/admin/messages" element={<AdminMessagesPage />} />
    </Routes>,
    { route: '/admin/messages', adminMessagesClient: client, client: admin() },
  );
  return { client, browser };
};

const row = (id: string) => document.getElementById(`message-${id}`)!;
const reader = () => screen.getByRole('complementary');
const field = () => within(reader()).getByRole('textbox', { name: 'תשובה ללקוח' });

describe('the conversation in the reader', () => {
  it('opens the first message’s conversation as soon as the list is there, and asks for it once', async () => {
    const { client } = renderWide();

    expect(
      await within(await screen.findByRole('complementary')).findByRole('form', {
        name: 'תשובה ללקוח',
      }),
    ).toBeVisible();
    expect(client.thread).toHaveBeenCalledTimes(1);
    expect(client.thread).toHaveBeenCalledWith(ID_A);
  });

  it('shows the conversation, then the box with its words, then "סימון כטופלה" and the reply by mail beside it', async () => {
    renderWide();

    const box = await within(await screen.findByRole('complementary')).findByRole('form', {
      name: 'תשובה ללקוח',
    });
    expect(within(reader()).getByText('הפנייה של a@example.com')).toBeVisible();
    expect(box).toHaveTextContent('הלקוח יראה את התשובה כ"התמיכה"');
    expect(within(reader()).getByRole('button', { name: /סימון כטופלה/ })).toBeVisible();
    // A conversation has an address too, and the reply by mail stays for the cases the box does not cover.
    expect(within(reader()).getByRole('link', { name: 'השב במייל' })).toHaveAttribute(
      'href',
      expect.stringContaining('mailto:a@example.com'),
    );
  });

  it('asks for a message once and never again for the window crossing 900 px: each look is recorded in the log', async () => {
    const { client, browser } = renderWide();
    await within(await screen.findByRole('complementary')).findByRole('form');

    browser.resize(600);
    await waitFor(() => expect(screen.queryByRole('complementary')).not.toBeInTheDocument());
    browser.resize(1000);
    await within(await screen.findByRole('complementary')).findByRole('form');

    expect(client.thread).toHaveBeenCalledTimes(1);
  });

  it('asks for a message once however often it is chosen, and for the next one when it is chosen', async () => {
    const { client } = renderWide();
    await within(await screen.findByRole('complementary')).findByRole('form');

    await userEvent.click(row(ID_B));
    await within(reader()).findByRole('heading', { level: 2, name: 'אחר' });
    await userEvent.click(row(ID_A));
    await within(reader()).findByRole('heading', { level: 2, name: 'בוטים ואסטרטגיות' });

    expect(client.thread.mock.calls.map(([id]) => id)).toEqual([ID_A, ID_B]);
  });

  it('shows the loading state, not the message that was open, while the next one is on its way', async () => {
    renderWide(ACCOUNTS, {
      thread: (id) =>
        id === ID_B
          ? new Promise<AdminThread>(() => undefined)
          : Promise.resolve({
              ...(ACCOUNTS.find((m) => m.id === id) as AdminMessage),
              messages: [],
            }),
    });
    await within(await screen.findByRole('complementary')).findByRole('form');

    await userEvent.click(row(ID_B));

    expect((await within(reader()).findAllByText('טוען')).length).toBeGreaterThan(0);
    expect(within(reader()).queryByRole('form')).not.toBeInTheDocument();
    expect(within(reader()).queryByText('הפנייה של a@example.com')).not.toBeInTheDocument();
  });

  it('never shows the late answer of a message that was left before it came', async () => {
    let finishB: (thread: AdminThread) => void = () => undefined;
    renderWide(ACCOUNTS, {
      thread: (id) =>
        id === ID_B
          ? new Promise<AdminThread>((resolve) => (finishB = resolve))
          : Promise.resolve({
              ...(ACCOUNTS.find((m) => m.id === id) as AdminMessage),
              messages: [],
            }),
    });
    await within(await screen.findByRole('complementary')).findByRole('form');

    await userEvent.click(row(ID_B));
    await userEvent.click(row(ID_C));
    await within(reader()).findByRole('heading', { level: 2, name: 'פרטיות ומידע אישי' });
    await act(async () => finishB({ ...(ACCOUNTS[1] as AdminMessage), messages: [] }));

    expect(
      within(reader()).getByRole('heading', { level: 2, name: 'פרטיות ומידע אישי' }),
    ).toBeVisible();
    expect(within(reader()).queryByText('הפנייה של b@example.com')).not.toBeInTheDocument();
  });

  it('asks for nothing on a phone, even when the first message is a conversation: nobody opened it, so no look is recorded', async () => {
    const { client } = renderWide(ACCOUNTS, {}, 500);
    await screen.findByRole('list', { name: 'הפניות' });

    expect(client.thread).not.toHaveBeenCalled();
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('asks for nothing for a message with no conversation: a visitor’s, or an account that is gone', async () => {
    const { client } = renderWide([
      sampleMessage({ id: ID_A, from: { kind: 'visitor', email: 'v@example.com' } }),
      sampleMessage({
        id: ID_B,
        from: { kind: 'account', userId: PERSON, email: null, emailVerified: null },
      }),
    ]);
    await screen.findByRole('list', { name: 'הפניות' });

    await userEvent.click(row(ID_B));

    expect(client.thread).not.toHaveBeenCalled();
    expect(within(reader()).queryByRole('form')).not.toBeInTheDocument();
  });

  it('says in the reader why a conversation could not be opened, and tries again', async () => {
    const answers: (() => Promise<AdminThread>)[] = [
      () => Promise.reject(new ApiError(503, 'SERVICE_UNAVAILABLE', 'x')),
      () => Promise.resolve({ ...(ACCOUNTS[0] as AdminMessage), messages: [] }),
    ];
    const { client } = renderWide(ACCOUNTS, {
      thread: () => (answers.shift() ?? (() => Promise.reject(new Error('x'))))(),
    });

    await within(await screen.findByRole('complementary')).findByRole('alert');
    await userEvent.click(within(reader()).getByRole('button', { name: 'נסו שוב' }));

    expect(await within(reader()).findByRole('form', { name: 'תשובה ללקוח' })).toBeVisible();
    expect(client.thread).toHaveBeenCalledTimes(2);
  });

  it('has no box in a handled message: its note says the person’s next message opens it again', async () => {
    renderWide([
      account(ID_A, 'a@example.com', { state: 'handled', handledAt: '2026-10-14T12:00:00.000Z' }),
    ]);

    expect(
      await within(await screen.findByRole('complementary')).findByText(
        'הפנייה טופלה. אם הלקוח יכתוב שוב, היא תיפתח מחדש.',
      ),
    ).toBeVisible();
    expect(within(reader()).queryByRole('textbox')).not.toBeInTheDocument();
    expect(
      within(reader()).queryByRole('button', { name: /סימון כטופלה/ }),
    ).not.toBeInTheDocument();
  });
});

describe('a reply from the reader', () => {
  it('is added to the conversation, empties the box, and turns the row to "waiting for the person"', async () => {
    const { client } = renderWide();
    await within(await screen.findByRole('complementary')).findByRole('form');
    expect(within(row(ID_A)).getByText('ממתינה לתשובה שלכם')).toBeVisible();
    await userEvent.type(field(), 'שלחנו לך קישור');

    await userEvent.click(within(reader()).getByRole('button', { name: 'שליחת תשובה' }));

    await waitFor(() => expect(client.reply).toHaveBeenCalledWith(ID_A, 'שלחנו לך קישור'));
    const entries = within(reader()).getByRole('list', { name: 'ההודעות בפנייה' });
    await waitFor(() => expect(within(entries).getAllByRole('listitem')).toHaveLength(2));
    expect(within(entries).getByText('שלחנו לך קישור')).toBeVisible();
    expect(field()).toHaveValue('');
    await waitFor(() => expect(within(row(ID_A)).getByText('ממתינה ללקוח')).toBeVisible());
    expect(within(row(ID_A)).queryByText('ממתינה לתשובה שלכם')).not.toBeInTheDocument();
  });

  it('keeps the text, and the row as it was, when the reply could not be recorded', async () => {
    renderWide(ACCOUNTS, {
      reply: () => Promise.reject(new ApiError(503, 'REPLY_NOT_RECORDED', 'x')),
    });
    await within(await screen.findByRole('complementary')).findByRole('form');
    await userEvent.type(field(), 'שלום');

    await userEvent.click(within(reader()).getByRole('button', { name: 'שליחת תשובה' }));

    expect(await within(reader()).findByRole('alert')).toHaveTextContent(/יומן האבטחה/);
    expect(field()).toHaveValue('שלום');
    expect(within(row(ID_A)).getByText('ממתינה לתשובה שלכם')).toBeVisible();
  });

  it('asks the bar for its number again, because nobody waits for the support in that conversation any more', async () => {
    const { client } = renderWide();
    await within(await screen.findByRole('complementary')).findByRole('form');
    await waitFor(() => expect(client.waitingCount).toHaveBeenCalled());
    const before = client.waitingCount.mock.calls.length;
    await userEvent.type(field(), 'שלחנו');

    await userEvent.click(within(reader()).getByRole('button', { name: 'שליחת תשובה' }));

    await waitFor(() => expect(client.waitingCount.mock.calls.length).toBeGreaterThan(before));
  });

  it('is not carried to another conversation: what was typed for one is never the answer to the next', async () => {
    renderWide();
    await within(await screen.findByRole('complementary')).findByRole('form');
    await userEvent.type(field(), 'טיוטה');

    await userEvent.click(row(ID_B));
    await within(reader()).findByRole('heading', { level: 2, name: 'אחר' });

    expect(field()).toHaveValue('');
  });
});

describe('marking handled from the reader', () => {
  it('asks the bar for its number again', async () => {
    const { client } = renderWide();
    await within(await screen.findByRole('complementary')).findByRole('form');
    await waitFor(() => expect(client.waitingCount).toHaveBeenCalled());
    const before = client.waitingCount.mock.calls.length;

    await userEvent.click(within(reader()).getByRole('button', { name: /סימון כטופלה/ }));

    await waitFor(() => expect(client.markHandled).toHaveBeenCalledWith(ID_A));
    await waitFor(() => expect(client.waitingCount.mock.calls.length).toBeGreaterThan(before));
  });
});
