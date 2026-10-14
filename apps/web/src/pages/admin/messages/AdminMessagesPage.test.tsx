import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { AdminMessagesPage as MessagesPage } from '../../../api/adminMessagesClient.js';
import { ApiError, NetworkError } from '../../../api/http.js';
import { GENERIC_ERROR_MESSAGE, NETWORK_ERROR_MESSAGE } from '../../../api/messages.js';
import { expectUnavailable } from '../../../test/availability.js';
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
    // An account's address is a link to the person.
    expect(within(card(ID_B)).getByText('חשבון מאומת')).toBeInTheDocument();
    expect(within(card(ID_B)).getByRole('link', { name: 'member@example.com' })).toHaveAttribute(
      'href',
      `/admin/users/${PERSON}`,
    );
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

  it('shows the text as text: never markup, never a link, each line with a direction of its own', async () => {
    const lines = [
      '<img src=x onerror=alert(1)>',
      'שורה שנייה https://example.com/x <b>תגית</b>',
      '',
      'abc after an empty line',
    ];
    renderPage(
      createFakeAdminMessagesClient({
        listMessages: () =>
          Promise.resolve(
            sampleMessagesPage([sampleMessage({ id: ID_A, message: lines.join('\n') })]),
          ),
      }),
    );
    await screen.findByText(/שורה שנייה/);
    const paragraph = within(card(ID_A)).getByText(/שורה שנייה/).parentElement!;
    const spans = Array.from(paragraph.children);
    expect(spans.map((span) => span.textContent)).toEqual(lines);
    for (const span of spans) expect(span).toHaveAttribute('dir', 'auto');
    expect(paragraph.querySelector('img, b, a')).toBeNull();
    expect(paragraph).toHaveClass('whitespace-pre-wrap');
  });

  it('keeps a blank line as a gap and drops the carriage return of a Windows line break', async () => {
    renderPage(
      createFakeAdminMessagesClient({
        listMessages: () =>
          Promise.resolve(
            sampleMessagesPage([
              sampleMessage({ id: ID_A, message: 'ראשונה בתיבה\r\n\r\nשלישית בתיבה' }),
            ]),
          ),
      }),
    );
    await screen.findByText('ראשונה בתיבה');
    const spans = Array.from(within(card(ID_A)).getByText('ראשונה בתיבה').parentElement!.children);
    expect(spans.map((span) => span.textContent)).toEqual(['ראשונה בתיבה', '', 'שלישית בתיבה']);
    expect(spans[1]).toHaveClass('min-h-7');
  });

  it('offers a reply by mail to the address, with the address escaped', async () => {
    renderPage();
    const reply = await screen.findByRole('link', { name: 'השב במייל' });
    expect(reply).toHaveAttribute(
      'href',
      `mailto:${encodeURIComponent('dana@example.com')}?subject=${encodeURIComponent('בנוגע לפנייה שלך')}`,
    );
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

  it('warns that a typed address proves nothing, and that every look is recorded', async () => {
    renderPage();
    await screen.findByText('dana@example.com');
    expect(inPage().getByText(/אל תשנו דבר בחשבון על סמך פנייה כזו/)).toBeInTheDocument();
    expect(inPage().getByText(/נרשמת ביומן האבטחה/)).toBeInTheDocument();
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
    // The badge, and the moment it was handled beside the moment it was written.
    expect(within(card(ID_A)).getAllByText(/טופלה/)).toHaveLength(2);
    expect(card(ID_A).querySelectorAll('time')).toHaveLength(2);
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

describe('marking a message handled', () => {
  const twoMessages = () =>
    createFakeAdminMessagesClient({
      listMessages: () =>
        Promise.resolve(
          sampleMessagesPage([
            sampleMessage({ id: ID_A, message: 'הראשונה בתיבה' }),
            sampleMessage({ id: ID_B, message: 'השנייה בתיבה' }),
            sampleMessage({ id: ID_C, message: 'השלישית בתיבה' }),
          ]),
        ),
    });
  const markButton = (id: string) => within(card(id)).getByRole('button', { name: /סימון כטופלה/ });

  it('gives each button a name of its own: the topic and who wrote', async () => {
    renderPage(twoMessages());
    await screen.findByText('הראשונה בתיבה');
    expect(markButton(ID_A)).toHaveAccessibleName(
      'סימון כטופלה: החשבון וההתחברות מאת dana@example.com',
    );
  });

  it('asks the API once, takes the message out of the open list and announces it', async () => {
    const client = renderPage(twoMessages());
    await screen.findByText('השנייה בתיבה');
    await userEvent.click(markButton(ID_B));

    await waitFor(() => expect(client.markHandled).toHaveBeenCalledWith(ID_B));
    expect(client.markHandled).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText('השנייה בתיבה')).not.toBeInTheDocument());
    expect(screen.getByText('הראשונה בתיבה')).toBeInTheDocument();
    expect(screen.getByText('השלישית בתיבה')).toBeInTheDocument();
    expect(inPage().getByText('מוצגות 2 פניות')).toBeInTheDocument();
    expect(announcement()).toHaveTextContent('הפנייה סומנה כטופלה');
  });

  it('puts the focus on the message that took its place, then on the one before, then on the heading', async () => {
    renderPage(twoMessages());
    await screen.findByText('השנייה בתיבה');

    await userEvent.click(markButton(ID_A));
    await waitFor(() => expect(card(ID_B)).toHaveFocus());

    await userEvent.click(markButton(ID_C));
    await waitFor(() => expect(card(ID_B)).toHaveFocus());

    await userEvent.click(markButton(ID_B));
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'פניות' })).toHaveFocus(),
    );
    expect(await screen.findByText('אין פניות פתוחות.')).toBeInTheDocument();
  });

  it('holds the button while it works and presses once however many clicks', async () => {
    let finish: () => void = () => undefined;
    const client = twoMessages();
    client.markHandled.mockImplementation(
      (id) =>
        new Promise((resolve) => {
          finish = () => resolve({ id, state: 'handled', handledAt: '2026-10-14T12:00:00.000Z' });
        }),
    );
    renderPage(client);
    await screen.findByText('הראשונה בתיבה');
    await userEvent.click(markButton(ID_A));
    await userEvent.click(markButton(ID_A));
    await userEvent.click(markButton(ID_B));

    expectUnavailable(markButton(ID_A));
    expect(client.markHandled).toHaveBeenCalledTimes(1);
    finish();
    await waitFor(() => expect(screen.queryByText('הראשונה בתיבה')).not.toBeInTheDocument());
  });

  it('keeps the message, says why in the page’s words, and lets the press be tried again', async () => {
    const client = twoMessages();
    client.markHandled.mockRejectedValueOnce(new NetworkError());
    renderPage(client);
    await screen.findByText('השנייה בתיבה');
    await userEvent.click(markButton(ID_B));

    expect(await within(card(ID_B)).findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    expect(screen.getByText('השנייה בתיבה')).toBeInTheDocument();
    expect(within(card(ID_A)).queryByRole('alert')).toBeNull();

    await userEvent.click(markButton(ID_B));
    await waitFor(() => expect(screen.queryByText('השנייה בתיבה')).not.toBeInTheDocument());
    expect(client.markHandled).toHaveBeenCalledTimes(2);
  });

  it('says the message is gone when the API cannot find it', async () => {
    const client = twoMessages();
    client.markHandled.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'x'));
    renderPage(client);
    await screen.findByText('הראשונה בתיבה');
    await userEvent.click(markButton(ID_A));
    expect(await within(card(ID_A)).findByRole('alert')).toHaveTextContent(
      'הפריט לא נמצא. ייתכן שנמחק בינתיים',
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
