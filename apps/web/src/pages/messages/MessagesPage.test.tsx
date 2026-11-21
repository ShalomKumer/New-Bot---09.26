import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../api/http.js';
import {
  createFakeThreadsClient,
  sampleThreadRow,
  sampleThreadsPage,
} from '../../test/fakeThreadsClient.js';
import { renderApp } from '../../test/render.js';
import { MessagesPage } from './MessagesPage.js';

// The narrow layout: the list is the page, and a row is a link to the page of one conversation (docs/design/support-thread.md, layout 1).
// The wide layout, with the reader beside the list, is `MessagesPage.wide.test.tsx`.

const ID_A = 'a'.repeat(24);
const ID_B = 'b'.repeat(24);
const ID_C = 'c'.repeat(24);

const ROWS = [
  sampleThreadRow({
    id: ID_A,
    topic: 'exchange',
    lastBy: 'support',
    last: 'מחקו את המפתח וצרו חדש\nבלי הרשאת משיכה',
    lastAt: '2026-11-12T10:00:00.000Z',
    newToPerson: true,
  }),
  sampleThreadRow({ id: ID_B, topic: 'account', lastBy: 'person', last: 'עדיין לא קיבלתי' }),
  sampleThreadRow({
    id: ID_C,
    topic: 'other',
    state: 'handled',
    lastBy: 'support',
    last: 'תודה, נסגר',
  }),
];

const renderList = (
  rows = ROWS,
  options: Parameters<typeof renderApp>[1] = {},
  nextCursor: string | null = null,
) => {
  const threadsClient = createFakeThreadsClient({
    listThreads: () => Promise.resolve(sampleThreadsPage(rows, nextCursor)),
  });
  renderApp(
    <Routes>
      <Route path="/messages" element={<MessagesPage />} />
      <Route path="/messages/:id" element={<p>one conversation</p>} />
      <Route path="/contact" element={<p>contact page</p>} />
    </Routes>,
    { route: '/messages', threadsClient, ...options },
  );
  return threadsClient;
};

describe('MessagesPage - the list', () => {
  it('is titled "הפניות שלי", with a way to write a new one', async () => {
    renderList();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'הפניות שלי' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'פנייה חדשה' })).toHaveAttribute('href', '/contact');
  });

  it('shows a row for each conversation as a link to its own page: the topic, who wrote last, the whole text on one line, the state', async () => {
    renderList();

    const list = await screen.findByRole('list', { name: 'הפניות' });
    const rows = within(list).getAllByRole('link');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveAttribute('href', `/messages/${ID_A}`);
    expect(rows[0]).toHaveTextContent('חיבור לבורסה ומפתחות');
    expect(rows[0]).toHaveTextContent('התמיכה: מחקו את המפתח וצרו חדש');
    expect(rows[0]).toHaveTextContent('בלי הרשאת משיכה');
    expect(rows[1]).toHaveTextContent('אתם: עדיין לא קיבלתי');
  });

  it('says the state in words: a new answer, waiting, closed', async () => {
    renderList();

    const [first, second, third] = within(
      await screen.findByRole('list', { name: 'הפניות' }),
    ).getAllByRole('link');
    expect(first).toHaveTextContent('תשובה חדשה');
    expect(second).toHaveTextContent('ממתינה לתשובה');
    expect(third).toHaveTextContent('נסגרה');
  });

  it('says "answered" for an open conversation whose last line is the support’s, once it is read', async () => {
    renderList([
      sampleThreadRow({ id: ID_A, lastBy: 'support', last: 'שלחנו', newToPerson: false }),
    ]);

    expect(await screen.findByRole('link', { name: /נענתה/ })).toBeInTheDocument();
  });

  it('counts them as plain text - a live region would announce the count every time it changed', async () => {
    renderList();

    const count = await screen.findByText(/3 פניות · 1 עם תשובה חדשה/);
    expect(count).not.toHaveAttribute('role');
    expect(count.closest('[aria-live], [role="status"]')).toBeNull();
  });

  it('says "one conversation" in words', async () => {
    renderList([sampleThreadRow({ id: ID_A })]);

    expect(await screen.findByText('פנייה אחת')).toBeInTheDocument();
  });

  it('opens nothing and reads nothing: a phone shows the list alone, so no conversation is fetched or marked read', async () => {
    const threadsClient = renderList();

    await screen.findByRole('list', { name: 'הפניות' });
    expect(threadsClient.thread).not.toHaveBeenCalled();
    expect(threadsClient.markRead).not.toHaveBeenCalled();
  });

  it('leads to the page of one conversation with a click on its row', async () => {
    renderList();

    await userEvent.click(
      (await screen.findAllByRole('link', { name: /חיבור לבורסה/ }))[0] as HTMLElement,
    );

    expect(await screen.findByText('one conversation')).toBeInTheDocument();
  });
});

describe('MessagesPage - nobody has written yet', () => {
  it('says so and makes "פנייה חדשה" the one orange act, with no second link to it', async () => {
    renderList([]);

    expect(await screen.findByText('עוד לא פניתם אלינו.')).toBeInTheDocument();
    expect(screen.getByText(/בעמוד "יצירת קשר"/)).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: 'פנייה חדשה' });
    expect(links).toHaveLength(1);
    expect(links[0]?.className).toMatch(/bg-cta/);
  });

  it('shows no list and no count', async () => {
    renderList([]);

    await screen.findByText('עוד לא פניתם אלינו.');
    expect(screen.queryByRole('list', { name: 'הפניות' })).not.toBeInTheDocument();
    expect(screen.queryByText(/פניות ·|פנייה אחת/)).not.toBeInTheDocument();
  });
});

describe('MessagesPage - more than a page', () => {
  it('says there are more and loads them with the cursor, never ending the list in silence', async () => {
    const threadsClient = createFakeThreadsClient({
      listThreads: ({ cursor }) =>
        Promise.resolve(
          cursor === undefined
            ? sampleThreadsPage([sampleThreadRow({ id: ID_A })], '1_next')
            : sampleThreadsPage([sampleThreadRow({ id: ID_B, topic: 'other' })], null),
        ),
    });
    renderList(ROWS, { threadsClient });
    expect(await screen.findByText(/יש עוד/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'טעינת עוד פניות' }));

    await waitFor(() =>
      expect(screen.getAllByRole('link', { name: /.+/ }).length).toBeGreaterThan(2),
    );
    expect(threadsClient.listThreads).toHaveBeenLastCalledWith({ cursor: '1_next' });
    expect(screen.queryByRole('button', { name: 'טעינת עוד פניות' })).not.toBeInTheDocument();
    expect(screen.queryByText(/יש עוד/)).not.toBeInTheDocument();
    // The focus goes to the first row that came, so a keyboard user is not left behind the button that went.
    await waitFor(() => expect(document.getElementById(`thread-${ID_B}`)).toHaveFocus());
  });

  it('keeps what is shown and says so when the next page cannot be read', async () => {
    const threadsClient = createFakeThreadsClient({
      listThreads: ({ cursor }) =>
        cursor === undefined
          ? Promise.resolve(sampleThreadsPage([sampleThreadRow({ id: ID_A })], '1_next'))
          : Promise.reject(new NetworkError()),
    });
    renderList(ROWS, { threadsClient });

    await userEvent.click(await screen.findByRole('button', { name: 'טעינת עוד פניות' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
    expect(screen.getByRole('button', { name: 'טעינת עוד פניות' })).toBeInTheDocument();
  });
});

describe('MessagesPage - loading and failing', () => {
  it('shows the loading state until the list is there', async () => {
    let finish: (page: ReturnType<typeof sampleThreadsPage>) => void = () => undefined;
    const threadsClient = createFakeThreadsClient({
      listThreads: () => new Promise((resolve) => (finish = resolve)),
    });
    renderList(ROWS, { threadsClient });

    expect(await screen.findByText('טוען')).toBeInTheDocument();
    finish(sampleThreadsPage([sampleThreadRow({ id: ID_A })]));
    expect(await screen.findByRole('list', { name: 'הפניות' })).toBeInTheDocument();
  });

  it('says why it could not load and offers a second try, which loads', async () => {
    // Each answer is made when it is asked for: a rejection made ahead of time is "unhandled" until something asks.
    const answers = [
      () => Promise.reject(new NetworkError()),
      () => Promise.resolve(sampleThreadsPage(ROWS)),
    ];
    const threadsClient = createFakeThreadsClient({
      listThreads: () => (answers.shift() ?? (() => Promise.resolve(sampleThreadsPage(ROWS))))(),
    });
    renderList(ROWS, { threadsClient });

    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
    await userEvent.click(screen.getByRole('button', { name: 'נסו שוב' }));

    expect(await screen.findByRole('list', { name: 'הפניות' })).toBeInTheDocument();
  });

  it('offers no second try after too many requests: a try that comes at once lengthens the wait', async () => {
    const threadsClient = createFakeThreadsClient({
      listThreads: () => Promise.reject(new ApiError(429, 'TOO_MANY_REQUESTS', 'x')),
    });
    renderList(ROWS, { threadsClient });

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'נסו שוב' })).not.toBeInTheDocument();
  });
});

describe('MessagesPage - back from a conversation', () => {
  it('gives the focus to the row that was left, and not to the title: the route’s own focus yields', async () => {
    renderList(ROWS, { route: { pathname: '/messages', state: { focusThread: ID_B } } });

    await waitFor(() => expect(document.getElementById(`thread-${ID_B}`)).toHaveFocus());
    expect(screen.getByRole('heading', { level: 1, name: 'הפניות שלי' })).not.toHaveFocus();
  });

  it('gives the focus to the title when the row is not on the page, so it is never lost', async () => {
    renderList(ROWS, { route: { pathname: '/messages', state: { focusThread: 'f'.repeat(24) } } });

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'הפניות שלי' })).toHaveFocus(),
    );
  });
});
