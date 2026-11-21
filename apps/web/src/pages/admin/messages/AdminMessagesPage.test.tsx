import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { AdminMessagesPage as MessagesPage } from '../../../api/adminMessagesClient.js';
import { ApiError, NetworkError } from '../../../api/http.js';
import { GENERIC_ERROR_MESSAGE, NETWORK_ERROR_MESSAGE } from '../../../api/messages.js';
import {
  createFakeAdminMessagesClient,
  sampleMessage,
  sampleMessagesPage,
  type FakeAdminMessagesClient,
} from '../../../test/fakeAdminMessagesClient.js';
import { renderApp } from '../../../test/render.js';
import { AdminMessagesPage } from './AdminMessagesPage.js';

const ID_A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const ID_B = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const ID_C = 'cccccccccccccccccccccccc';
const PERSON = '507f1f77bcf86cd799439011';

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

const renderPage = (
  client: FakeAdminMessagesClient = createFakeAdminMessagesClient(),
  route = '/admin/messages',
) => {
  renderApp(
    <Routes>
      <Route
        path="/admin/messages"
        element={
          <>
            <AdminMessagesPage />
            <Probe />
          </>
        }
      />
      <Route path="/admin/users/:id" element={<p>one person page</p>} />
      <Route path="/verify-email" element={<p>verify first</p>} />
    </Routes>,
    { route, adminMessagesClient: client },
  );
  return client;
};

const where = () => screen.getByLabelText('where').textContent;
const announcement = () => document.querySelector('.sr-only[aria-live]');
const card = (id: string) => document.getElementById(`message-${id}`)!;
const inPage = () => within(screen.getByRole('main'));

describe('AdminMessagesPage', () => {
  it('asks for the open ones, newest first as the API gives them, and shows each with what matters', async () => {
    const client = renderPage(
      createFakeAdminMessagesClient({
        listMessages: () =>
          Promise.resolve(
            sampleMessagesPage([
              sampleMessage({ id: ID_A, topic: 'exchange', message: 'שאלה על מפתח' }),
              sampleMessage({
                id: ID_B,
                topic: 'bots',
                message: 'שאלה על בוט',
                from: { kind: 'visitor', email: 'other@example.com' },
              }),
            ]),
          ),
      }),
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'פניות' })).toBeInTheDocument();
    await waitFor(() => expect(client.listMessages).toHaveBeenCalledWith({ state: 'open' }));
    const first = within(await screen.findByText('שאלה על מפתח').then(() => card(ID_A)));
    expect(first.getByText('חיבור לבורסה ומפתחות')).toBeInTheDocument();
    expect(first.getByText('שאלה על מפתח')).toBeInTheDocument();
    expect(first.getByText('dana@example.com')).toBeInTheDocument();
    expect(inPage().getByText('מוצגות 2 פניות')).toBeInTheDocument();
    expect(announcement()).toHaveTextContent('נמצאו 2 פניות');
  });

  it('tells a visitor’s address (typed, not proven) from an account’s', async () => {
    renderPage(
      createFakeAdminMessagesClient({
        listMessages: () =>
          Promise.resolve(
            sampleMessagesPage([
              sampleMessage({ id: ID_A, from: { kind: 'visitor', email: 'typed@example.com' } }),
              sampleMessage({
                id: ID_B,
                from: {
                  kind: 'account',
                  userId: PERSON,
                  email: 'member@example.com',
                  emailVerified: true,
                },
              }),
              sampleMessage({
                id: ID_C,
                from: {
                  kind: 'account',
                  userId: PERSON,
                  email: 'late@example.com',
                  emailVerified: false,
                },
              }),
            ]),
          ),
      }),
    );
    await screen.findByText('typed@example.com');

    expect(within(card(ID_A)).getByText('כתובת לא מאומתת')).toBeInTheDocument();
    expect(within(card(ID_A)).queryByRole('link', { name: 'typed@example.com' })).toBeNull();
    // In a row an account's address is text: the row is one link, and holds no second one (the link to the person is in the message's page).
    expect(within(card(ID_B)).getByText('חשבון מאומת')).toBeInTheDocument();
    expect(within(card(ID_B)).getByText('member@example.com')).toBeInTheDocument();
    expect(within(card(ID_B)).queryByRole('link')).toBeNull();
    expect(within(card(ID_C)).getByText('הכתובת בחשבון לא אומתה')).toBeInTheDocument();
  });

  it('shows an account that is gone as such, with its id, not as an error', async () => {
    renderPage(
      createFakeAdminMessagesClient({
        listMessages: () =>
          Promise.resolve(
            sampleMessagesPage([
              sampleMessage({
                id: ID_A,
                from: { kind: 'account', userId: PERSON, email: null, emailVerified: null },
              }),
            ]),
          ),
      }),
    );
    await screen.findByText('חשבון שנמחק');
    expect(within(card(ID_A)).getByText(PERSON)).toBeInTheDocument();
    expect(within(card(ID_A)).queryByRole('link', { name: PERSON })).toBeNull();
    expect(within(card(ID_A)).queryByRole('link', { name: 'השב במייל' })).toBeNull();
  });

  it('shows only the first line that says anything, as plain text: the whole message is on its own page', async () => {
    renderPage(
      createFakeAdminMessagesClient({
        listMessages: () =>
          Promise.resolve(
            sampleMessagesPage([
              sampleMessage({
                id: ID_A,
                message: '\n  <img src=x onerror=alert(1)>\nשורה שנייה של ההודעה',
              }),
            ]),
          ),
      }),
    );

    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
    expect(screen.queryByText('שורה שנייה של ההודעה')).not.toBeInTheDocument();
  });

  it('makes each row a link to the page of its own message, and opens nothing: a phone records no look for a message nobody opened', async () => {
    const client = renderPage();

    const link = await screen.findByRole('link', { name: /חיבור לבורסה|החשבון וההתחברות/ });
    expect(link).toHaveAttribute('href', `/admin/messages/${ID_A}`);
    expect(link.tagName).toBe('A');
    expect(client.thread).not.toHaveBeenCalled();
  });

  it('says in each row whose turn it is: waiting for the support, waiting for the person, reopened', async () => {
    const account = (id: string, overrides = {}) =>
      sampleMessage({
        id,
        from: {
          kind: 'account',
          userId: PERSON,
          email: `${id.slice(0, 3)}@example.com`,
          emailVerified: true,
        },
        ...overrides,
      });
    renderPage(
      createFakeAdminMessagesClient({
        listMessages: () =>
          Promise.resolve(
            sampleMessagesPage([
              account(ID_A),
              account(ID_B, { lastReplyBy: 'support' }),
              account(ID_C, {
                lastReplyBy: 'person',
                lastAt: '2026-10-13T10:00:00.000Z',
                reopenedAt: '2026-10-13T10:00:00.000Z',
              }),
            ]),
          ),
      }),
    );
    await screen.findByText('aaa@example.com');

    expect(within(card(ID_A)).getByText('ממתינה לתשובה שלכם')).toBeInTheDocument();
    expect(within(card(ID_B)).getByText('ממתינה ללקוח')).toBeInTheDocument();
    expect(within(card(ID_C)).getByText('נפתחה מחדש')).toBeInTheDocument();
  });

  it('says nothing of whose turn it is for a visitor’s message: it has no conversation', async () => {
    renderPage();
    await screen.findByText('dana@example.com');

    expect(within(card(ID_A)).queryByText(/ממתינה/)).toBeNull();
  });

  it('says there are no open messages, and no handled ones, in words', async () => {
    renderPage(
      createFakeAdminMessagesClient({
        listMessages: () => Promise.resolve(sampleMessagesPage([])),
      }),
    );
    expect(await screen.findByText('אין פניות פתוחות.')).toBeInTheDocument();
    expect(announcement()).toHaveTextContent('אין פניות');
  });

  it('shows an error, in the page’s words and not the server’s', async () => {
    renderPage(
      createFakeAdminMessagesClient({
        listMessages: () => Promise.reject(new ApiError(500, 'INTERNAL_ERROR', 'stack trace')),
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(GENERIC_ERROR_MESSAGE);
    expect(screen.queryByText(/stack trace/)).not.toBeInTheDocument();
  });

  it('warns that a typed address proves nothing, and that every look and every reply is recorded', async () => {
    renderPage();
    await screen.findByText('dana@example.com');
    expect(inPage().getByText(/אל תשנו דבר בחשבון על סמך פנייה כזו/)).toBeInTheDocument();
    expect(
      inPage().getByText(/כל צפייה בתיבה, וכל תשובה, נרשמות ביומן האבטחה/),
    ).toBeInTheDocument();
  });

  it('sends an unverified admin to verify, not to a raw error', async () => {
    renderPage(
      createFakeAdminMessagesClient({
        listMessages: () => Promise.reject(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x')),
      }),
    );
    expect(await screen.findByText('verify first')).toBeInTheDocument();
  });
});

describe('the open and the handled', () => {
  it('lives in the address: the link to the handled ones asks for them, and the current one is marked', async () => {
    const client = renderPage();
    await screen.findByText('dana@example.com');
    const nav = screen.getByRole('navigation', { name: 'סינון פניות' });
    expect(within(nav).getByRole('link', { name: 'פתוחות' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'שטופלו' })).not.toHaveAttribute('aria-current');

    await userEvent.click(within(nav).getByRole('link', { name: 'שטופלו' }));
    expect(where()).toBe('/admin/messages?state=handled');
    await waitFor(() => expect(client.listMessages).toHaveBeenLastCalledWith({ state: 'handled' }));
    expect(within(nav).getByRole('link', { name: 'שטופלו' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('opens on the handled ones from a link, and shows them without the button to mark them', async () => {
    const client = renderPage(
      createFakeAdminMessagesClient({
        listMessages: () =>
          Promise.resolve(
            sampleMessagesPage([
              sampleMessage({
                id: ID_A,
                state: 'handled',
                handledAt: '2026-10-13T10:00:00.000Z',
              }),
            ]),
          ),
      }),
      '/admin/messages?state=handled',
    );
    await screen.findByText('dana@example.com');
    expect(client.listMessages).toHaveBeenCalledWith({ state: 'handled' });
    expect(within(card(ID_A)).getByText('טופלה')).toBeInTheDocument();
    expect(within(card(ID_A)).queryByRole('button', { name: /סימון כטופלה/ })).toBeNull();
  });

  it('reads anything but `handled` in the address as the open ones', async () => {
    const client = renderPage(createFakeAdminMessagesClient(), '/admin/messages?state=all&x=1');
    await screen.findByText('dana@example.com');
    expect(client.listMessages).toHaveBeenCalledWith({ state: 'open' });
  });

  it('follows Back: the list is asked again for the state the address names', async () => {
    const client = renderPage();
    await screen.findByText('dana@example.com');
    await userEvent.click(screen.getByRole('link', { name: 'שטופלו' }));
    await waitFor(() => expect(client.listMessages).toHaveBeenLastCalledWith({ state: 'handled' }));
    await userEvent.click(screen.getByRole('button', { name: 'חזרה בהיסטוריה' }));
    await waitFor(() => expect(client.listMessages).toHaveBeenLastCalledWith({ state: 'open' }));
    expect(where()).toBe('/admin/messages');
  });
});

describe('back from the page of one message', () => {
  it('gives the focus to the row that was left, and not to the title: the route’s own focus yields', async () => {
    renderApp(
      <Routes>
        <Route path="/admin/messages" element={<AdminMessagesPage />} />
      </Routes>,
      {
        route: { pathname: '/admin/messages', state: { focusThread: ID_B } },
        adminMessagesClient: createFakeAdminMessagesClient({
          listMessages: () =>
            Promise.resolve(
              sampleMessagesPage([sampleMessage({ id: ID_A }), sampleMessage({ id: ID_B })]),
            ),
        }),
      },
    );

    await waitFor(() => expect(card(ID_B)).toHaveFocus());
    expect(screen.getByRole('heading', { level: 1, name: 'פניות' })).not.toHaveFocus();
  });

  it('gives the focus to the title when the row is not in the list, so it is never lost', async () => {
    renderApp(
      <Routes>
        <Route path="/admin/messages" element={<AdminMessagesPage />} />
      </Routes>,
      {
        route: { pathname: '/admin/messages', state: { focusThread: 'f'.repeat(24) } },
        adminMessagesClient: createFakeAdminMessagesClient(),
      },
    );

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'פניות' })).toHaveFocus(),
    );
  });
});

describe('more messages', () => {
  const cursor = '1760000000000_cccccccccccccccccccccccc';
  const paged = (): FakeAdminMessagesClient => {
    const client = createFakeAdminMessagesClient();
    client.listMessages.mockImplementation((query): Promise<MessagesPage> => {
      if (query.cursor === undefined) {
        return Promise.resolve(
          sampleMessagesPage([sampleMessage({ id: ID_A, message: 'בעמוד הראשון' })], cursor),
        );
      }
      return Promise.resolve(
        sampleMessagesPage([sampleMessage({ id: ID_B, message: 'בעמוד השני' })], null),
      );
    });
    return client;
  };

  it('loads the next page with the cursor and the same state, adds it below, and puts the focus on the first new one', async () => {
    const client = renderPage(paged(), '/admin/messages?state=handled');
    await screen.findByText('בעמוד הראשון');
    expect(inPage().getByText('מוצגות 1 פניות · יש עוד')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'טעינת עוד פניות' }));

    expect(await screen.findByText('בעמוד השני')).toBeInTheDocument();
    expect(client.listMessages).toHaveBeenLastCalledWith({ state: 'handled', cursor });
    expect(screen.getByText('בעמוד הראשון')).toBeInTheDocument();
    await waitFor(() => expect(card(ID_B)).toHaveFocus());
    expect(screen.queryByRole('button', { name: 'טעינת עוד פניות' })).not.toBeInTheDocument();
    expect(announcement()).toHaveTextContent('נטענו עוד 1 פניות');
  });

  it('says why a page could not be added, and keeps the ones shown and the button', async () => {
    const client = paged();
    client.listMessages.mockImplementation((query) =>
      query.cursor === undefined
        ? Promise.resolve(
            sampleMessagesPage([sampleMessage({ id: ID_A, message: 'בעמוד הראשון' })], cursor),
          )
        : Promise.reject(new NetworkError()),
    );
    renderPage(client);
    await screen.findByText('בעמוד הראשון');
    await userEvent.click(screen.getByRole('button', { name: 'טעינת עוד פניות' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    expect(screen.getByText('בעמוד הראשון')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'טעינת עוד פניות' })).toBeInTheDocument();
  });

  it('shows nothing of a page that arrives after the person moved to the other state', async () => {
    let finish: (page: MessagesPage) => void = () => undefined;
    const client = createFakeAdminMessagesClient();
    client.listMessages.mockImplementation((query) => {
      if (query.state === 'handled') {
        return Promise.resolve(
          sampleMessagesPage([sampleMessage({ id: ID_C, message: 'מהמטופלות' })]),
        );
      }
      if (query.cursor === undefined) {
        return Promise.resolve(
          sampleMessagesPage([sampleMessage({ id: ID_A, message: 'בעמוד הראשון' })], cursor),
        );
      }
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    renderPage(client);
    await screen.findByText('בעמוד הראשון');
    await userEvent.click(screen.getByRole('button', { name: 'טעינת עוד פניות' }));
    await userEvent.click(screen.getByRole('link', { name: 'שטופלו' }));
    await screen.findByText('מהמטופלות');

    finish(sampleMessagesPage([sampleMessage({ id: ID_B, message: 'מאוחר מדי' })]));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByText('מאוחר מדי')).not.toBeInTheDocument();
    expect(screen.getByText('מהמטופלות')).toBeInTheDocument();
  });
});
