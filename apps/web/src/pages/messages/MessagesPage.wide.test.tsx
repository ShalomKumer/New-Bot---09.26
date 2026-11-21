import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/http.js';
import type { PersonThread } from '../../api/threadsClient.js';
import {
  createFakeThreadsClient,
  sampleEntry,
  sampleThread,
  sampleThreadRow,
  sampleThreadsPage,
} from '../../test/fakeThreadsClient.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { stubScreenWidth } from '../../test/stubScreenWidth.js';
import { MessagesPage } from './MessagesPage.js';

// On a screen 900 px wide or more "הפניות שלי" is a list of rows beside the open conversation (docs/design/support-thread.md, layout 1).
// The other file of this page runs on the narrow layout, where the list is the page.

const ID_A = 'a'.repeat(24);
const ID_B = 'b'.repeat(24);

const ROW_A = sampleThreadRow({
  id: ID_A,
  topic: 'exchange',
  lastBy: 'support',
  last: 'מחקו את המפתח וצרו חדש',
  lastAt: '2026-11-12T10:00:00.000Z',
  newToPerson: true,
});
const ROW_B = sampleThreadRow({
  id: ID_B,
  topic: 'account',
  lastBy: 'person',
  last: 'עדיין לא קיבלתי',
  lastAt: '2026-11-11T10:00:00.000Z',
});

const THREADS: Readonly<Record<string, PersonThread>> = {
  [ID_A]: sampleThread({
    id: ID_A,
    topic: 'exchange',
    at: '2026-11-10T09:00:00.000Z',
    lastAt: '2026-11-12T10:00:00.000Z',
    newToPerson: true,
    messages: [
      sampleEntry({ by: 'person', text: 'המפתח שלי נדחה', at: '2026-11-10T09:00:00.000Z' }),
      sampleEntry({
        by: 'support',
        text: 'מחקו את המפתח וצרו חדש',
        at: '2026-11-12T10:00:00.000Z',
      }),
    ],
  }),
  [ID_B]: sampleThread({
    id: ID_B,
    topic: 'account',
    at: '2026-11-11T10:00:00.000Z',
    lastAt: '2026-11-11T10:00:00.000Z',
    messages: [sampleEntry({ text: 'עדיין לא קיבלתי', at: '2026-11-11T10:00:00.000Z' })],
  }),
};

afterEach(() => vi.unstubAllGlobals());

/** A person who is signed in: the bar asks for the number of new answers only for someone who is. */
const signedIn = () => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
  return client;
};

const renderWide = (overrides: Parameters<typeof createFakeThreadsClient>[0] = {}) => {
  const threadsClient = createFakeThreadsClient({
    listThreads: () => Promise.resolve(sampleThreadsPage([ROW_A, ROW_B])),
    thread: (id) => Promise.resolve(THREADS[id] ?? sampleThread({ id })),
    ...overrides,
  });
  const browser = stubScreenWidth(1200);
  renderApp(
    <Routes>
      <Route path="/messages" element={<MessagesPage />} />
    </Routes>,
    { route: '/messages', threadsClient, client: signedIn() },
  );
  return { threadsClient, browser };
};

const reader = () => screen.getByRole('complementary');
const field = () => within(reader()).getByRole('textbox');

describe('MessagesPage - wide, the reader beside the list', () => {
  it('shows the first conversation at once, in the reader, with its heading, its messages and its box', async () => {
    renderWide();

    const heading = await screen.findByRole('heading', { level: 2, name: 'חיבור לבורסה ומפתחות' });
    expect(reader()).toHaveAttribute('aria-labelledby', heading.id);
    const entries = within(reader()).getByRole('list', { name: 'ההודעות בפנייה' });
    expect(within(entries).getAllByRole('listitem')).toHaveLength(2);
    expect(within(entries).getByText('אתם')).toBeInTheDocument();
    expect(within(entries).getByText('התמיכה')).toBeInTheDocument();
    expect(field()).toBeInTheDocument();
  });

  it('marks the row that is chosen, and says which panel it controls', async () => {
    renderWide();

    const rows = within(await screen.findByRole('list', { name: 'הפניות' })).getAllByRole('button');
    expect(rows[0]).toHaveAttribute('aria-current', 'true');
    expect(rows[0]).toHaveAttribute('aria-controls', reader().id);
    expect(rows[1]).not.toHaveAttribute('aria-current');
  });

  it('reads the conversation once it is on screen: "read" carries the time of its last message, from the answer', async () => {
    const { threadsClient } = renderWide();

    await waitFor(() => expect(threadsClient.markRead).toHaveBeenCalledTimes(1));
    expect(threadsClient.markRead).toHaveBeenCalledWith(ID_A, '2026-11-12T10:00:00.000Z');
  });

  it('flips the row the moment it is read, and asks for the bar’s number again', async () => {
    const { threadsClient } = renderWide();
    const rowA = (await screen.findAllByRole('button', { name: /חיבור לבורסה/ }))[0] as HTMLElement;

    await waitFor(() => expect(rowA).not.toHaveTextContent('תשובה חדשה'));
    expect(rowA).toHaveTextContent('נענתה');
    // Asked once when the page loaded, and again once the conversation was read.
    await waitFor(() => expect(threadsClient.newCount.mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it('says nothing aloud about the read: it is not announced', async () => {
    const { threadsClient } = renderWide();
    await waitFor(() => expect(threadsClient.markRead).toHaveBeenCalled());

    expect(document.querySelector('.sr-only[aria-live]')).toHaveTextContent('');
  });

  it('does not read a conversation that has nothing new', async () => {
    const { threadsClient } = renderWide({
      listThreads: () => Promise.resolve(sampleThreadsPage([ROW_B])),
    });

    await screen.findByRole('heading', { level: 2, name: 'החשבון וההתחברות' });
    expect(threadsClient.markRead).not.toHaveBeenCalled();
  });

  it('opens another conversation with a click on its row, says so, and fetches it', async () => {
    const { threadsClient } = renderWide();
    await screen.findByRole('heading', { level: 2, name: 'חיבור לבורסה ומפתחות' });

    await userEvent.click(
      (await screen.findAllByRole('button', { name: /החשבון וההתחברות/ }))[0] as HTMLElement,
    );

    expect(
      await screen.findByRole('heading', { level: 2, name: 'החשבון וההתחברות' }),
    ).toBeInTheDocument();
    expect(threadsClient.thread).toHaveBeenCalledWith(ID_B);
    expect(document.querySelector('.sr-only[aria-live]')).toHaveTextContent(
      'הפנייה נפתחה: החשבון וההתחברות',
    );
  });

  it('never shows the answer of a conversation that was left before it came', async () => {
    let finishA: (thread: PersonThread) => void = () => undefined;
    renderWide({
      thread: (id) =>
        id === ID_A
          ? new Promise<PersonThread>((resolve) => (finishA = resolve))
          : Promise.resolve(THREADS[id] ?? sampleThread({ id })),
    });
    await screen.findAllByRole('button', { name: /החשבון וההתחברות/ });

    await userEvent.click(
      screen.getAllByRole('button', { name: /החשבון וההתחברות/ })[0] as HTMLElement,
    );
    await screen.findByRole('heading', { level: 2, name: 'החשבון וההתחברות' });
    await act(async () => {
      finishA(THREADS[ID_A] as PersonThread);
    });

    expect(screen.getByRole('heading', { level: 2, name: 'החשבון וההתחברות' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'חיבור לבורסה ומפתחות' })).not.toBeInTheDocument();
  });

  it('shows the loading state, not the conversation that was open, while the next one is on its way', async () => {
    renderWide({
      thread: (id) =>
        id === ID_B
          ? new Promise<PersonThread>(() => undefined)
          : Promise.resolve(THREADS[id] ?? sampleThread({ id })),
    });
    await screen.findByRole('heading', { level: 2, name: 'חיבור לבורסה ומפתחות' });

    await userEvent.click(
      screen.getAllByRole('button', { name: /החשבון וההתחברות/ })[0] as HTMLElement,
    );

    // The word is drawn once for the eye and once in the status region for a screen reader.
    expect((await within(reader()).findAllByText('טוען')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('heading', { name: 'חיבור לבורסה ומפתחות' })).not.toBeInTheDocument();
    expect(within(reader()).queryByRole('form')).not.toBeInTheDocument();
  });

  it('shows the same words for a conversation that is not there, whoever it belonged to', async () => {
    renderWide({
      thread: () => Promise.reject(new ApiError(404, 'NOT_FOUND', 'x')),
    });

    expect(
      await within(await screen.findByRole('complementary')).findByRole('alert'),
    ).toHaveTextContent('הפנייה לא נמצאה');
  });

  it('says why a conversation did not load, and tries again', async () => {
    // Each answer is made when it is asked for: a rejection made ahead of time is "unhandled" until something asks.
    const answers: (() => Promise<PersonThread>)[] = [
      () => Promise.reject(new ApiError(503, 'SERVICE_UNAVAILABLE', 'x')),
      () => Promise.resolve(THREADS[ID_A] as PersonThread),
    ];
    renderWide({
      thread: () => (answers.shift() ?? (() => Promise.resolve(THREADS[ID_A] as PersonThread)))(),
    });

    await within(await screen.findByRole('complementary')).findByRole('alert');
    await userEvent.click(within(reader()).getByRole('button', { name: 'נסו שוב' }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'חיבור לבורסה ומפתחות' }),
    ).toBeInTheDocument();
  });

  describe('the box', () => {
    it('is not sticky and does not scroll inside itself: a thread taller than the screen would hide its last field', async () => {
      renderWide();
      await screen.findByRole('heading', { level: 2, name: 'חיבור לבורסה ומפתחות' });

      expect(reader()).not.toHaveClass('sticky');
      expect(reader().className).not.toMatch(/overflow-y-auto|max-h-/);
      expect(reader()).not.toHaveAttribute('tabindex');
    });

    it('has its label, the limit, the support’s fixed line and what is kept, with the link to the policy', async () => {
      renderWide();
      await screen.findByRole('heading', { level: 2, name: 'חיבור לבורסה ומפתחות' });

      const box = within(reader()).getByRole('form', { name: 'התשובה שלכם' });
      expect(field()).toHaveAccessibleName('התשובה שלכם');
      expect(field()).toHaveAccessibleDescription('עד 2,000 תווים');
      expect(box).toHaveTextContent(
        'התמיכה לא נותנת ייעוץ השקעות, ולעולם לא תבקש סיסמה, קוד אימות או מפתח',
      );
      expect(box).toHaveTextContent('ההודעה נשמרת כל עוד החשבון קיים, ונמחקת יחד איתו');
      expect(within(box).getByRole('link', { name: 'מדיניות הפרטיות' })).toHaveAttribute(
        'href',
        '/legal/privacy',
      );
    });

    it('says, while the support has not answered, that nothing is promised and a running bot can be stopped without waiting', async () => {
      renderWide({ listThreads: () => Promise.resolve(sampleThreadsPage([ROW_B])) });

      expect(
        await within(await screen.findByRole('complementary')).findByText(/אין זמן מענה מובטח/),
      ).toBeInTheDocument();
      expect(reader()).toHaveTextContent('אפשר להשהות אותו בעמוד הבוטים בלי לחכות לתשובה');
    });

    it('does not say it once the support has answered', async () => {
      renderWide();

      await screen.findByRole('heading', { level: 2, name: 'חיבור לבורסה ומפתחות' });
      expect(reader()).not.toHaveTextContent('אין זמן מענה מובטח');
    });

    it('sends the reply, adds it to the conversation, empties the box and updates the row and the number', async () => {
      const { threadsClient } = renderWide();
      await screen.findByRole('heading', { level: 2, name: 'חיבור לבורסה ומפתחות' });
      await userEvent.type(field(), 'תודה, יצרתי מפתח חדש');
      const askedBefore = threadsClient.newCount.mock.calls.length;

      await userEvent.click(within(reader()).getByRole('button', { name: 'שליחה' }));

      await waitFor(() =>
        expect(threadsClient.reply).toHaveBeenCalledWith(ID_A, 'תודה, יצרתי מפתח חדש'),
      );
      const entries = within(reader()).getByRole('list', { name: 'ההודעות בפנייה' });
      await waitFor(() => expect(within(entries).getAllByRole('listitem')).toHaveLength(3));
      expect(within(entries).getByText('תודה, יצרתי מפתח חדש')).toBeInTheDocument();
      expect(field()).toHaveValue('');
      const rowA = screen.getAllByRole('button', { name: /חיבור לבורסה/ })[0] as HTMLElement;
      expect(rowA).toHaveTextContent('אתם: תודה, יצרתי מפתח חדש');
      expect(rowA).toHaveTextContent('ממתינה לתשובה');
      expect(threadsClient.newCount.mock.calls.length).toBeGreaterThan(askedBefore);
      expect(document.querySelector('.sr-only[aria-live]')).toHaveTextContent('התשובה נשלחה');
    });

    it('turns a closed conversation open when the person writes into it: the label, the note and the flag change', async () => {
      const closed = sampleThread({
        id: ID_A,
        topic: 'exchange',
        state: 'handled',
        messages: [
          sampleEntry({ by: 'person', text: 'שאלה', at: '2026-11-10T09:00:00.000Z' }),
          sampleEntry({ by: 'support', text: 'תשובה', at: '2026-11-11T09:00:00.000Z' }),
        ],
        lastAt: '2026-11-11T09:00:00.000Z',
      });
      const { threadsClient } = renderWide({
        listThreads: () =>
          Promise.resolve(
            sampleThreadsPage([
              sampleThreadRow({ id: ID_A, topic: 'exchange', state: 'handled', lastBy: 'support' }),
            ]),
          ),
        thread: () => Promise.resolve(closed),
        reply: (_id, text) =>
          Promise.resolve({
            message: sampleEntry({ by: 'person', text, at: '2026-11-12T09:00:00.000Z' }),
            state: 'open',
            reopened: true,
          }),
      });
      await within(await screen.findByRole('complementary')).findByRole('form', {
        name: 'הודעה חדשה',
      });
      expect(reader()).toHaveTextContent('הפנייה נסגרה. הודעה חדשה כאן תפתח אותה מחדש.');
      expect(reader()).toHaveTextContent('נסגרה');

      await userEvent.type(field(), 'עוד שאלה');
      await userEvent.click(within(reader()).getByRole('button', { name: 'שליחה' }));

      await within(reader()).findByRole('form', { name: 'התשובה שלכם' });
      expect(reader()).not.toHaveTextContent('הפנייה נסגרה');
      expect(within(reader()).getByText('ממתינה לתשובה')).toBeInTheDocument();
      expect(threadsClient.reply).toHaveBeenCalledTimes(1);
    });

    it('turns the box read-only with a notice when the limit of the day is reached, and keeps the text', async () => {
      renderWide({ reply: () => Promise.reject(new ApiError(429, 'CONTACT_DAILY_LIMIT', 'x')) });
      await screen.findByRole('heading', { level: 2, name: 'חיבור לבורסה ומפתחות' });
      await userEvent.type(field(), 'עוד אחת');

      await userEvent.click(within(reader()).getByRole('button', { name: 'שליחה' }));

      expect(await within(reader()).findByText(/הגעתם למגבלת ההודעות להיום/)).toBeInTheDocument();
      expect(field()).toHaveAttribute('readonly');
      expect(field()).toHaveValue('עוד אחת');
    });

    it('does not carry what was typed in one conversation into another', async () => {
      renderWide();
      await screen.findByRole('heading', { level: 2, name: 'חיבור לבורסה ומפתחות' });
      await userEvent.type(field(), 'טיוטה של הראשונה');

      await userEvent.click(
        screen.getAllByRole('button', { name: /החשבון וההתחברות/ })[0] as HTMLElement,
      );
      await screen.findByRole('heading', { level: 2, name: 'החשבון וההתחברות' });

      expect(field()).toHaveValue('');
    });
  });
});
