import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { CONTACT_TOPICS, CONTACT_VISITOR_MESSAGE_DAYS } from '@app/shared';
import { ApiError, NetworkError } from '../../api/http.js';
import {
  GENERIC_ERROR_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  SECRET_IN_MESSAGE,
} from '../../api/messages.js';
import { buttonClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { CONTACT_TOPIC_LABELS } from '../../lib/contactTopics.js';
import { expectAvailable, expectFieldLocked, expectUnavailable } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser, unauthorized } from '../../test/fakeAuthClient.js';
import { createFakeContactClient, type FakeContactClient } from '../../test/fakeContactClient.js';
import { renderApp } from '../../test/render.js';
import { ContactPage } from './ContactPage.js';

const MESSAGE = 'לא קיבלתי את המייל לאימות הכתובת, גם אחרי כמה דקות';
const announcement = () => document.querySelector('.sr-only[aria-live]');
// The page and the announcer say the same sentence: look inside the page's own content.
const inPage = () => within(screen.getByRole('main'));

const visitor = () => {
  const client = createFakeAuthClient();
  client.me.mockRejectedValue(unauthorized());
  return client;
};

const renderPage = (
  contactClient: FakeContactClient = createFakeContactClient(),
  client = visitor(),
) => {
  renderApp(
    <Routes>
      <Route path="/contact" element={<ContactPage />} />
      <Route path="/help" element={<p>help page</p>} />
    </Routes>,
    { route: '/contact', client, contactClient },
  );
  return contactClient;
};

const emailField = () => screen.getByLabelText('האימייל שלכם');
const topicField = () => screen.getByRole('combobox', { name: 'נושא' });
const messageField = () => screen.getByLabelText('ההודעה');
const submit = () => screen.getByRole('button', { name: 'שליחה' });

const fill = async ({
  email = 'dana@example.com',
  topic = 'account',
  message = MESSAGE,
}: { email?: string | null; topic?: string; message?: string } = {}) => {
  if (email !== null) await userEvent.type(emailField(), email);
  if (topic !== '') await userEvent.selectOptions(topicField(), topic);
  if (message !== '') await userEvent.type(messageField(), message);
};

describe('ContactPage - a visitor', () => {
  it('asks for an address, a topic and a text, and says what not to write', async () => {
    renderPage();
    // The form is what says the session check is over: the title of the card that waited is replaced by the title of this one.
    await screen.findByLabelText('האימייל שלכם');
    expect(screen.getByRole('heading', { level: 1, name: 'יצירת קשר' })).toBeInTheDocument();
    expect(emailField()).toHaveAttribute('autocomplete', 'email');
    expect(emailField()).toHaveAccessibleDescription(/לא נשנה דבר בחשבון/);
    expect(screen.getByText(/אל תכתבו כאן סיסמה, קוד אימות או מפתח API/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'עמוד העזרה' })).toHaveAttribute('href', '/help');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says what happens to the message and for how long, with the days the database keeps it', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    const notice = inPage().getByText(/נשמר כדי שנוכל לענות/);
    expect(notice).toHaveTextContent(`נמחקת אחרי ${CONTACT_VISITOR_MESSAGE_DAYS} יום`);
    expect(notice).toHaveTextContent('ורק מפעיל האתר ומי שהוא הסמיך לטפל בפניות רואים אותו');
    expect(notice).toHaveTextContent('בלי התחברות');
  });

  it('links the privacy policy under the form, in a new tab so the text typed is not lost', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    const link = screen.getByRole('link', { name: 'מדיניות הפרטיות' });
    expect(link).toHaveAttribute('href', '/legal/privacy');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(link).toHaveAccessibleDescription('נפתח בלשונית חדשה');
  });

  it('puts the notice between the text and the send button, and the keyboard passes through its link', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    const link = screen.getByRole('link', { name: 'מדיניות הפרטיות' });
    expect(
      messageField().compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(link.compareDocumentPosition(submit()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    messageField().focus();
    await userEvent.tab();
    expect(link).toHaveFocus();
    await userEvent.tab();
    expect(submit()).toHaveFocus();
  });

  it('has no "הפניות שלי" to point to for a visitor: nothing of the conversation reaches an address nobody proved', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    await fill();
    await userEvent.click(submit());

    expect(await screen.findByText(/הפנייה נשלחה\. תודה/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'הפניות שלי' })).not.toBeInTheDocument();
  });

  it('does not repeat the notice on the page that says it was sent', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    await fill();
    await userEvent.click(submit());

    expect(await screen.findByText(/הפנייה נשלחה\. תודה/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'מדיניות הפרטיות' })).not.toBeInTheDocument();
  });

  it('offers every topic in words, after a prompt that is not a topic', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    const options = within(topicField()).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      'בחרו נושא',
      ...CONTACT_TOPICS.map((topic) => CONTACT_TOPIC_LABELS[topic]),
    ]);
    expect(options.map((option) => (option as HTMLOptionElement).value)).toEqual([
      '',
      ...CONTACT_TOPICS,
    ]);
  });

  it('offers the topic "נגישות" before "אחר" (the accessibility statement sends people to it), and sends it as it is', async () => {
    const client = renderPage();
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    const labels = within(topicField())
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(labels.indexOf('נגישות')).toBeGreaterThan(0);
    expect(labels.indexOf('נגישות')).toBeLessThan(labels.indexOf('אחר'));
    expect(labels.at(-1)).toBe('אחר');

    await fill({ topic: 'accessibility' });
    await userEvent.click(submit());
    await waitFor(() => expect(client.sendAsVisitor).toHaveBeenCalledTimes(1));
    expect(client.sendAsVisitor).toHaveBeenCalledWith(
      { email: 'dana@example.com', topic: 'accessibility', message: MESSAGE },
      undefined,
    );
  });

  it('refuses an empty form without calling the API, and puts focus on the first thing to fix', async () => {
    const client = renderPage();
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    await userEvent.click(submit());

    expect(emailField()).toHaveAccessibleDescription(/^נא להזין כתובת אימייל/);
    expect(topicField()).toHaveAccessibleDescription('נא לבחור נושא');
    expect(messageField()).toHaveAccessibleDescription(/קצרה מדי/);
    expect(emailField()).toHaveFocus();
    expect(client.sendAsVisitor).not.toHaveBeenCalled();
  });

  it('refuses an address that is not one', async () => {
    const client = renderPage();
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    await fill({ email: 'not-an-address' });
    await userEvent.click(submit());
    expect(emailField()).toHaveAccessibleDescription(/^כתובת האימייל אינה תקינה/);
    expect(client.sendAsVisitor).not.toHaveBeenCalled();
  });

  it('refuses a text that is too short, too long, or shaped like a key - each with its reason', async () => {
    const client = renderPage();
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    await fill({ message: 'קצר' });
    await userEvent.click(submit());
    expect(messageField()).toHaveAccessibleDescription(/קצרה מדי/);

    await userEvent.clear(messageField());
    await userEvent.click(messageField());
    await userEvent.paste('א'.repeat(2001));
    await userEvent.click(submit());
    expect(messageField()).toHaveAccessibleDescription(/ארוכה מדי/);

    await userEvent.clear(messageField());
    await userEvent.click(messageField());
    await userEvent.paste(`המפתח שלי הוא ${'aB3dE6gH9jK2mN5pQ8sT1vW4yZ7cF0hL'}`);
    await userEvent.click(submit());
    expect(messageField()).toHaveAccessibleDescription(expect.stringContaining(SECRET_IN_MESSAGE));
    expect(client.sendAsVisitor).not.toHaveBeenCalled();
  });

  it('clears a mistake as soon as the field is edited', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    await userEvent.click(submit());
    expect(topicField()).toHaveAttribute('aria-invalid', 'true');
    await userEvent.selectOptions(topicField(), 'bots');
    expect(topicField()).not.toHaveAttribute('aria-invalid');
    await userEvent.type(emailField(), 'a');
    expect(emailField()).not.toHaveAttribute('aria-invalid');
  });

  it('sends the cleaned-up address, the topic and the trimmed text - and nothing else', async () => {
    const client = renderPage();
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    await fill({ email: '  dana@example.com ', topic: 'exchange', message: `  ${MESSAGE}  ` });
    await userEvent.click(submit());

    await waitFor(() => expect(client.sendAsVisitor).toHaveBeenCalledTimes(1));
    // The check is off in this test, so no proof goes with it.
    expect(client.sendAsVisitor).toHaveBeenCalledWith(
      { email: 'dana@example.com', topic: 'exchange', message: MESSAGE },
      undefined,
    );
    expect(client.sendAsAccount).not.toHaveBeenCalled();
  });

  it('names the address the way the API keeps it - in lower case', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    await fill({ email: 'Dana@Example.COM' });
    await userEvent.click(submit());
    expect(await screen.findByText('dana@example.com')).toBeInTheDocument();
  });

  it('shows that it was sent, to which address, hands the focus to the page and announces it', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    await fill();
    await userEvent.click(submit());

    expect(await screen.findByText(/הפנייה נשלחה\. תודה/)).toBeInTheDocument();
    // The address is in the highlight of every address the site acts on, and left to right inside the sentence.
    expect(screen.getByText('dana@example.com')).toHaveClass('bg-butter');
    expect(screen.getByText('dana@example.com')).toHaveAttribute('dir', 'ltr');
    // The full stop is joined to the address (U+2060), so it cannot stand alone on the next line (found in the browser walk), and a
    // long address breaks inside itself instead of pushing the page sideways.
    const sentence = screen.getByText('dana@example.com').parentElement as HTMLElement;
    expect(sentence.textContent).toContain('dana@example.com⁠.');
    expect(sentence.className).toContain('[overflow-wrap:anywhere]');
    expect(screen.queryByRole('button', { name: 'שליחה' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'יצירת קשר' })).toHaveFocus();
    const toHelp = screen.getByRole('link', { name: 'לעמוד העזרה' });
    expect(toHelp).toHaveAttribute('href', '/help');
    // No orange: nothing else on this page is a main act.
    expect(toHelp.className).toBe(buttonClassName('outline', 'w-full'));
    expect(announcement()).toHaveTextContent('הפנייה נשלחה');
    // It promises no time for an answer.
    expect(screen.getByText(/לא מתחייבים לזמן תשובה/)).toBeInTheDocument();
  });

  it('holds the form while it sends, and sends once however many times it is pressed', async () => {
    let finish: () => void = () => undefined;
    const client = renderPage(
      createFakeContactClient({
        sendAsVisitor: () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      }),
    );
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    await fill();
    await userEvent.click(submit());
    await userEvent.click(submit());

    expectUnavailable(submit());
    expectFieldLocked(emailField());
    expectFieldLocked(messageField());
    // A select has no `readonly`: it says `aria-disabled`, stays focusable, and a change is not passed on.
    expect(topicField()).toHaveAttribute('aria-disabled', 'true');
    await userEvent.selectOptions(topicField(), 'bots');
    expect(topicField()).toHaveValue('account');
    // Nothing on the page is `disabled`: a control that becomes so can lose the focus.
    expect(document.querySelectorAll('[disabled]')).toHaveLength(0);
    expect(client.sendAsVisitor).toHaveBeenCalledTimes(1);

    await act(async () => {
      finish();
    });
    expect(await inPage().findByText(/הפנייה נשלחה/)).toBeInTheDocument();
  });

  describe('when the API refuses', () => {
    const refuse = async (error: Error) => {
      const client = renderPage(
        createFakeContactClient({ sendAsVisitor: () => Promise.reject(error) }),
      );
      await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
      await fill();
      await userEvent.click(submit());
      return client;
    };

    it('points at the text when the API finds a key in it, in the page’s words and not the server’s', async () => {
      await refuse(new ApiError(400, 'CONTACT_LOOKS_LIKE_SECRET', 'server text'));
      expect(await screen.findByText(SECRET_IN_MESSAGE)).toBeInTheDocument();
      expect(messageField()).toHaveAccessibleDescription(
        expect.stringContaining(SECRET_IN_MESSAGE),
      );
      expect(messageField()).toHaveFocus();
      expect(screen.queryByText('server text')).not.toBeInTheDocument();
      expectAvailable(submit());
    });

    it('points at the field the API named', async () => {
      await refuse(
        new ApiError(400, 'VALIDATION_ERROR', 'Invalid request', [
          { path: 'email', message: 'Invalid email' },
        ]),
      );
      expect(await screen.findByText('כתובת האימייל אינה תקינה')).toBeInTheDocument();
      expect(emailField()).toHaveFocus();
    });

    it('says that too many were sent, without claiming for how long - two limits answer the same way', async () => {
      await refuse(new ApiError(429, 'TOO_MANY_REQUESTS', 'Too many messages today'));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'נשלחו יותר מדי פניות בזמן קצר. אפשר לנסות שוב מאוחר יותר',
      );
      expect(screen.queryByText(/מחר/)).not.toBeInTheDocument();
      // The text is still there to send later.
      expect(messageField()).toHaveValue(MESSAGE);
    });

    it('says there is no connection, and keeps what was typed', async () => {
      await refuse(new NetworkError());
      expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE);
      expect(messageField()).toHaveValue(MESSAGE);
      expect(emailField()).toHaveValue('dana@example.com');
    });

    it('says something went wrong, without the server’s text, for anything else', async () => {
      await refuse(new ApiError(500, 'INTERNAL_ERROR', 'stack trace here'));
      expect(await screen.findByRole('alert')).toHaveTextContent(GENERIC_ERROR_MESSAGE);
      expect(screen.queryByText(/stack trace/)).not.toBeInTheDocument();
    });
  });
});

describe('ContactPage - a signed-in account', () => {
  const signedIn = (overrides = {}) => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true, ...overrides }));
    return client;
  };

  it('asks for no address: the answer goes to the one on the account, and the page says which', async () => {
    renderPage(createFakeContactClient(), signedIn({ email: 'dana@example.com' }));
    await screen.findByText('dana@example.com');
    expect(screen.queryByLabelText('האימייל שלכם')).not.toBeInTheDocument();
    expect(screen.getByText(/כתובת החשבון/)).toBeInTheDocument();
  });

  it('tells an account its message stays as long as the account does - not the visitor’s days - and links the policy', async () => {
    renderPage(createFakeContactClient(), signedIn());
    await screen.findByText('dana@example.com');
    const notice = inPage().getByText(/נשמר כדי שנוכל לענות/);
    expect(notice).toHaveTextContent('כל עוד החשבון קיים, ונמחק יחד איתו');
    expect(notice).toHaveTextContent('ורק מפעיל האתר ומי שהוא הסמיך לטפל בפניות רואים אותו');
    expect(notice).not.toHaveTextContent(String(CONTACT_VISITOR_MESSAGE_DAYS));
    expect(screen.getByRole('link', { name: 'מדיניות הפרטיות' })).toHaveAttribute(
      'href',
      '/legal/privacy',
    );
  });

  it('sends the topic and the text through the account route, and never an address', async () => {
    const client = renderPage(createFakeContactClient(), signedIn());
    await screen.findByText('dana@example.com');
    await fill({ email: null, topic: 'bots' });
    await userEvent.click(submit());

    await waitFor(() => expect(client.sendAsAccount).toHaveBeenCalledTimes(1));
    expect(client.sendAsAccount).toHaveBeenCalledWith({ topic: 'bots', message: MESSAGE });
    expect(client.sendAsVisitor).not.toHaveBeenCalled();
    expect(await inPage().findByText(/הפנייה נשלחה/)).toBeInTheDocument();
    expect(screen.getByText('dana@example.com')).toBeInTheDocument();
  });

  it('points to "הפניות שלי" once the message is sent, where the conversation goes on - and promises no answer', async () => {
    renderPage(createFakeContactClient(), signedIn());
    await screen.findByText('dana@example.com');
    await fill({ email: null, topic: 'bots' });
    await userEvent.click(submit());

    // The bar has the same link for a signed-in person; this is the one in the page.
    const link = await inPage().findByRole('link', { name: 'הפניות שלי' });
    expect(link).toHaveAttribute('href', '/messages');
    expect(link.closest('p')).toHaveTextContent('אם יהיו');
    expect(link.closest('p')).not.toHaveTextContent(/תוך|שעות|ימים/);
  });

  it('tells an account that never verified its address that the answer goes to an address that may be wrong, and how to fix it', async () => {
    renderPage(createFakeContactClient(), signedIn({ emailVerified: false }));
    await screen.findByText('dana@example.com');
    // A note of its own with an icon, not a line of small grey text.
    expect(
      screen
        .getByText(/עוד לא אומתה/)
        .closest('[class*="border-"]')
        ?.querySelector('svg'),
    ).not.toBeNull();
    expect(screen.getByRole('link', { name: 'עמוד אימות הכתובת' })).toHaveAttribute(
      'href',
      '/verify-email',
    );
  });

  it('says nothing of the kind to an account whose address was verified', async () => {
    renderPage(createFakeContactClient(), signedIn({ emailVerified: true }));
    await screen.findByText('dana@example.com');
    expect(screen.queryByText(/עוד לא אומתה/)).not.toBeInTheDocument();
  });

  it('is open to an account that never verified its address', async () => {
    const client = renderPage(createFakeContactClient(), signedIn({ emailVerified: false }));
    await screen.findByText('dana@example.com');
    await fill({ email: null });
    await userEvent.click(submit());
    await waitFor(() => expect(client.sendAsAccount).toHaveBeenCalledTimes(1));
  });

  it('checks the topic and the text, not an address', async () => {
    const client = renderPage(createFakeContactClient(), signedIn());
    await screen.findByText('dana@example.com');
    await userEvent.click(submit());
    expect(topicField()).toHaveFocus();
    expect(client.sendAsAccount).not.toHaveBeenCalled();
  });

  it('waits for the session check before it shows a form, so an account is never offered the visitor’s', async () => {
    const client = createFakeAuthClient();
    client.me.mockReturnValue(new Promise(() => undefined));
    renderPage(createFakeContactClient(), client);
    expect(screen.getByText('טוען')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'יצירת קשר' })).toBeInTheDocument();
    // No character while the session is checked.
    expect(document.querySelector('[data-or="peek"]')).toBeNull();
    expect(screen.queryByLabelText('האימייל שלכם')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'שליחה' })).not.toBeInTheDocument();
  });
});

describe('ContactPage - Or and the card (docs/design/help-contact.md, round 2)', () => {
  const orOf = () => document.querySelector('[data-or="peek"]') as HTMLElement | null;

  it('has Or over the card, calm while the person writes, and hidden from a screen reader', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });

    expect(orOf()).not.toBeNull();
    expect(orOf()).toHaveAttribute('data-mood', 'calm');
    expect(orOf()).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('is sad on a mistake, calm again once every mistake is cleared', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    await userEvent.click(submit());
    expect(orOf()).toHaveAttribute('data-mood', 'sad');

    await userEvent.type(emailField(), 'dana@example.com');
    await userEvent.selectOptions(topicField(), 'bots');
    await userEvent.type(messageField(), MESSAGE);
    expect(orOf()).toHaveAttribute('data-mood', 'calm');
  });

  it('is sad when the API refuses the whole form, and keeps what was typed', async () => {
    renderPage(
      createFakeContactClient({ sendAsVisitor: () => Promise.reject(new NetworkError()) }),
    );
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    await fill();
    await userEvent.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    expect(orOf()).toHaveAttribute('data-mood', 'sad');
    expect(messageField()).toHaveValue(MESSAGE);
  });

  it('smiles when the message is sent, in the same card that held the form (it does not arrive again)', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    const before = orOf();
    const card = before?.parentElement;
    await fill();
    await userEvent.click(submit());

    expect(await screen.findByText(/הפנייה נשלחה\. תודה/)).toBeInTheDocument();
    expect(orOf()).toBe(before);
    expect(orOf()?.parentElement).toBe(card);
    expect(orOf()).toHaveAttribute('data-mood', 'happy');
  });

  it('is sad, not smiling, when the API finds a key in the text', async () => {
    renderPage(
      createFakeContactClient({
        sendAsVisitor: () =>
          Promise.reject(new ApiError(400, 'CONTACT_LOOKS_LIKE_SECRET', 'server text')),
      }),
    );
    await screen.findByRole('heading', { level: 1, name: 'יצירת קשר' });
    await fill();
    await userEvent.click(submit());

    expect(await screen.findByText(SECRET_IN_MESSAGE)).toBeInTheDocument();
    expect(orOf()).toHaveAttribute('data-mood', 'sad');
  });
});
