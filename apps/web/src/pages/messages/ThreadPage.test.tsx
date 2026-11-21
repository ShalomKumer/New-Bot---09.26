import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../api/http.js';
import type { PersonThread } from '../../api/threadsClient.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import {
  createFakeThreadsClient,
  sampleEntry,
  sampleThread,
  sampleThreadRow,
  sampleThreadsPage,
} from '../../test/fakeThreadsClient.js';
import { renderApp } from '../../test/render.js';
import { MessagesPage } from './MessagesPage.js';
import { ThreadPage } from './ThreadPage.js';

const ID = 'a'.repeat(24);

const ANSWERED = sampleThread({
  id: ID,
  topic: 'exchange',
  at: '2026-11-10T09:00:00.000Z',
  lastAt: '2026-11-12T10:00:00.000Z',
  newToPerson: true,
  messages: [
    sampleEntry({ by: 'person', text: 'המפתח שלי נדחה', at: '2026-11-10T09:00:00.000Z' }),
    sampleEntry({ by: 'support', text: 'מחקו את המפתח וצרו חדש', at: '2026-11-12T10:00:00.000Z' }),
  ],
});

const signedIn = () => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
  return client;
};

const renderThread = (
  overrides: Parameters<typeof createFakeThreadsClient>[0] = {},
  route = `/messages/${ID}`,
) => {
  const threadsClient = createFakeThreadsClient({
    thread: () => Promise.resolve(ANSWERED),
    listThreads: () =>
      Promise.resolve(sampleThreadsPage([sampleThreadRow({ id: ID, topic: 'exchange' })])),
    ...overrides,
  });
  renderApp(
    <Routes>
      <Route path="/messages" element={<MessagesPage />} />
      <Route path="/messages/:id" element={<ThreadPage />} />
    </Routes>,
    { route, threadsClient, client: signedIn() },
  );
  return threadsClient;
};

describe('ThreadPage', () => {
  it('shows one conversation on a page of its own: its topic is the page’s heading, and it takes the focus', async () => {
    const threadsClient = renderThread();

    const heading = await screen.findByRole('heading', { level: 1, name: 'חיבור לבורסה ומפתחות' });
    expect(heading).toHaveAttribute('tabindex', '-1');
    await waitFor(() => expect(heading).toHaveFocus());
    expect(threadsClient.thread).toHaveBeenCalledWith(ID);
    const entries = screen.getByRole('list', { name: 'ההודעות בפנייה' });
    expect(within(entries).getAllByRole('listitem')).toHaveLength(2);
  });

  it('is a labelled region named by that heading', async () => {
    renderThread();

    const heading = await screen.findByRole('heading', { level: 1, name: 'חיבור לבורסה ומפתחות' });
    expect(screen.getByRole('region', { name: 'חיבור לבורסה ומפתחות' })).toHaveAttribute(
      'aria-labelledby',
      heading.id,
    );
  });

  it('is titled "הפניות שלי" while it loads, with the way back above', async () => {
    renderThread({ thread: () => new Promise<PersonThread>(() => undefined) });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'הפניות שלי' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'לכל הפניות' })).toHaveAttribute('href', '/messages');
  });

  it('says "not found" the same way for a conversation that is another person’s and one that does not exist', async () => {
    renderThread({ thread: () => Promise.reject(new ApiError(404, 'NOT_FOUND', 'x')) });

    expect(await screen.findByRole('alert')).toHaveTextContent('הפנייה לא נמצאה');
    expect(screen.getByRole('heading', { level: 1, name: 'הפניות שלי' })).toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });

  it('says why it could not load and offers a second try, which loads it', async () => {
    const answers: (() => Promise<PersonThread>)[] = [
      () => Promise.reject(new NetworkError()),
      () => Promise.resolve(ANSWERED),
    ];
    renderThread({ thread: () => (answers.shift() ?? (() => Promise.resolve(ANSWERED)))() });

    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
    await userEvent.click(screen.getByRole('button', { name: 'נסו שוב' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'חיבור לבורסה ומפתחות' }),
    ).toBeInTheDocument();
  });

  it('reads the conversation with the time of the last message of the answer, and asks for the bar’s number again', async () => {
    const threadsClient = renderThread();
    await screen.findByRole('heading', { level: 1, name: 'חיבור לבורסה ומפתחות' });

    await waitFor(() =>
      expect(threadsClient.markRead).toHaveBeenCalledWith(ID, '2026-11-12T10:00:00.000Z'),
    );
    // Asked once when the page loaded, and again once the conversation was read.
    await waitFor(() => expect(threadsClient.newCount.mock.calls.length).toBeGreaterThanOrEqual(2));
    expect(threadsClient.markRead).toHaveBeenCalledTimes(1);
  });

  it('adds the reply to the conversation, and a closed one opens again', async () => {
    const closed = sampleThread({ ...ANSWERED, state: 'handled', newToPerson: false });
    const threadsClient = renderThread({
      thread: () => Promise.resolve(closed),
      reply: (_id, text) =>
        Promise.resolve({
          message: sampleEntry({ by: 'person', text, at: '2026-11-13T09:00:00.000Z' }),
          state: 'open',
          reopened: true,
        }),
    });
    await screen.findByRole('form', { name: 'הודעה חדשה' });
    expect(screen.getByText('נסגרה')).toBeInTheDocument();

    await userEvent.type(screen.getByRole('textbox'), 'חזרתי עם שאלה');
    await userEvent.click(screen.getByRole('button', { name: 'שליחה' }));

    await screen.findByRole('form', { name: 'התשובה שלכם' });
    const entries = screen.getByRole('list', { name: 'ההודעות בפנייה' });
    expect(within(entries).getAllByRole('listitem')).toHaveLength(3);
    expect(within(entries).getByText('חזרתי עם שאלה')).toBeInTheDocument();
    expect(screen.queryByText(/הפנייה נסגרה\./)).not.toBeInTheDocument();
    expect(threadsClient.reply).toHaveBeenCalledWith(ID, 'חזרתי עם שאלה');
  });

  describe('the way back', () => {
    it('leads to the list and gives the focus to the row of this conversation, not to the page’s title', async () => {
      renderThread();
      await screen.findByRole('heading', { level: 1, name: 'חיבור לבורסה ומפתחות' });

      await userEvent.click(screen.getByRole('link', { name: 'לכל הפניות' }));

      const row = await screen.findByRole('link', { name: /חיבור לבורסה/ });
      await waitFor(() => expect(row).toHaveFocus());
      expect(screen.getByRole('heading', { level: 1, name: 'הפניות שלי' })).not.toHaveFocus();
    });

    it('does the same for a keyboard user', async () => {
      renderThread();
      await screen.findByRole('heading', { level: 1, name: 'חיבור לבורסה ומפתחות' });

      screen.getByRole('link', { name: 'לכל הפניות' }).focus();
      await userEvent.keyboard('{Enter}');

      const row = await screen.findByRole('link', { name: /חיבור לבורסה/ });
      await waitFor(() => expect(row).toHaveFocus());
    });
  });
});
