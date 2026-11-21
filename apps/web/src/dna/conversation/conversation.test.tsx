import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError } from '../../api/http.js';
import type { ThreadEntry } from '../../api/threadsClient.js';
import { useReplyBox, type UseReplyBoxOptions } from '../../conversation/useReplyBox.js';
import { renderApp } from '../../test/render.js';
import { ReplyBox } from './ReplyBox.js';
import { Thread } from './Thread.js';
import { ThreadHeading } from './ThreadHeading.js';
import { PersonFlag, SupportFlag } from './ThreadFlag.js';

const announcement = () => document.querySelector('.sr-only[aria-live]');

/** The box as a page assembles it: the hook for what it does, the component for how it looks. */
const Box = <Result,>(props: UseReplyBoxOptions<Result>) => {
  const box = useReplyBox(props);
  return (
    <ReplyBox
      label="התשובה שלכם"
      hint="עד 2,000 תווים"
      value={box.value}
      onChange={box.change}
      onSubmit={() => void box.submit()}
      submitLabel="שליחה"
      sendingLabel="שולחים..."
      status={box.status}
      fieldError={box.fieldError}
      alert={box.alert}
      textareaRef={box.textareaRef}
    />
  );
};

const field = () => screen.getByRole('textbox', { name: 'התשובה שלכם' });
const submitButton = () => screen.getByRole('button', { name: 'שליחה' });

const renderBox = (
  overrides: Partial<UseReplyBoxOptions<string>> = {},
  side: 'person' | 'support' = 'person',
) => {
  const send = vi.fn<(text: string) => Promise<string>>(() => Promise.resolve('stored'));
  const onSent = vi.fn();
  const onClosed = vi.fn();
  renderApp(<Box side={side} send={send} onSent={onSent} onClosed={onClosed} {...overrides} />);
  return { send, onSent, onClosed };
};

describe('Thread', () => {
  const entries: readonly ThreadEntry[] = [
    { by: 'person', text: 'לא קיבלתי את המייל', at: '2026-11-10T09:30:00.000Z' },
    { by: 'support', text: 'שלחנו קישור חדש', at: '2026-11-10T11:00:00.000Z' },
  ];
  const names = { person: 'אתם', support: 'התמיכה' };

  it('is an ordered list with a name, and every writer is named in words', () => {
    renderApp(<Thread entries={entries} names={names} label="ההודעות בפנייה" />);

    const list = screen.getByRole('list', { name: 'ההודעות בפנייה' });
    expect(list.tagName).toBe('OL');
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0] as HTMLElement).getByText('אתם')).toBeInTheDocument();
    expect(within(items[1] as HTMLElement).getByText('התמיכה')).toBeInTheDocument();
  });

  it('gives the support’s message the brand edge at its start, and the person’s none', () => {
    renderApp(<Thread entries={entries} names={names} label="ההודעות בפנייה" />);

    const [person, support] = screen.getAllByRole('listitem');
    expect(support).toHaveClass('border-s-brand');
    expect(person).not.toHaveClass('border-s-brand');
  });

  it('shows the text as text: markup stays visible and an address is not a link', () => {
    renderApp(
      <Thread
        entries={[
          { by: 'person', text: '<b>x</b>\nhttps://example.com', at: entries[0]?.at ?? '' },
        ]}
        names={names}
        label="ההודעות"
      />,
    );

    expect(screen.getByText('<b>x</b>')).toBeInTheDocument();
    expect(screen.getByText('https://example.com')).toBeInTheDocument();
    // The writer's name is a <b>; the text itself holds no element and no link.
    expect(document.querySelector('span[dir="auto"] b, a')).toBeNull();
  });

  it('names no operator: the support is the support', () => {
    renderApp(<Thread entries={entries} names={names} label="ההודעות" />);

    expect(screen.queryByText(/operator|מפעיל/)).not.toBeInTheDocument();
  });
});

describe('ThreadHeading', () => {
  it('is an h1 on the page of one conversation and an h2 in the reader, and can take the focus', () => {
    const { unmount } = renderApp(
      <ThreadHeading
        level={1}
        id="t"
        title="חיבור לבורסה ומפתחות"
        flag={null}
        openedAt="2026-11-10T09:30:00.000Z"
        count={3}
      />,
    );
    const h1 = screen.getByRole('heading', { level: 1, name: 'חיבור לבורסה ומפתחות' });
    expect(h1).toHaveAttribute('tabindex', '-1');
    unmount();

    renderApp(
      <ThreadHeading
        level={2}
        id="t"
        title="אחר"
        flag={null}
        openedAt="2026-11-10T09:30:00.000Z"
        count={1}
      />,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'אחר' })).toBeInTheDocument();
  });

  it('says how many messages, and "one message" in words', () => {
    const { unmount } = renderApp(
      <ThreadHeading
        level={2}
        id="t"
        title="אחר"
        flag={null}
        openedAt="2026-11-10T09:30:00.000Z"
        count={1}
      />,
    );
    expect(screen.getByText(/הודעה אחת/)).toBeInTheDocument();
    unmount();

    renderApp(
      <ThreadHeading
        level={2}
        id="t"
        title="אחר"
        flag={null}
        openedAt="2026-11-10T09:30:00.000Z"
        count={4}
      />,
    );
    expect(screen.getByText(/הודעות/)).toHaveTextContent(/4\s+הודעות/);
  });
});

describe('the flags are words and an icon, never colour alone', () => {
  it.each([
    ['new_reply', 'תשובה חדשה'],
    ['waiting', 'ממתינה לתשובה'],
    ['answered', 'נענתה'],
    ['closed', 'נסגרה'],
  ] as const)('the person’s: %s', (flag, words) => {
    renderApp(<PersonFlag flag={flag} />);
    expect(screen.getByText(words)).toBeInTheDocument();
  });

  it.each([
    ['waiting_for_support', 'ממתינה לתשובה שלכם'],
    ['reopened', 'נפתחה מחדש'],
    ['waiting_for_person', 'ממתינה ללקוח'],
    ['handled', 'טופלה'],
  ] as const)('the operator’s: %s', (flag, words) => {
    renderApp(<SupportFlag flag={flag} />);
    expect(screen.getByText(words)).toBeInTheDocument();
  });

  it('draws a new answer with the bell, an icon of the kind that needs a look', () => {
    renderApp(<PersonFlag flag="new_reply" />);
    expect(screen.getByText('תשובה חדשה').querySelector('svg')).not.toBeNull();
  });
});

describe('ReplyBox', () => {
  it('has a label, its hint tied to the field, and no maxlength: a pasted text is never cut', () => {
    renderBox();

    expect(field()).not.toHaveAttribute('maxlength');
    expect(field()).toHaveAccessibleDescription('עד 2,000 תווים');
    expect(screen.getByRole('form', { name: 'התשובה שלכם' })).toBeInTheDocument();
  });

  it('sends the trimmed text, empties the box, says so aloud, and leaves the focus where it was', async () => {
    const { send, onSent } = renderBox();
    await userEvent.type(field(), '  תודה רבה  ');

    submitButton().focus();
    await userEvent.keyboard('{Enter}');

    await waitFor(() => expect(onSent).toHaveBeenCalledWith('stored'));
    expect(send).toHaveBeenCalledWith('תודה רבה');
    expect(field()).toHaveValue('');
    expect(announcement()).toHaveTextContent('התשובה נשלחה');
    expect(submitButton()).toHaveFocus();
  });

  it('holds the box while a send is in flight: read-only, aria-disabled, never disabled', async () => {
    let finish: (value: string) => void = () => undefined;
    renderBox({ send: () => new Promise<string>((resolve) => (finish = resolve)) });
    await userEvent.type(field(), 'שלום');

    await userEvent.click(submitButton());

    expect(field()).toHaveAttribute('readonly');
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true');
    expect(submitButton()).not.toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('שולחים...');
    await act(async () => {
      finish('stored');
    });
    await waitFor(() => expect(field()).not.toHaveAttribute('readonly'));
  });

  it('cannot send twice: a second press while the first is in flight sends nothing', async () => {
    let finish: (value: string) => void = () => undefined;
    const send = vi.fn<(text: string) => Promise<string>>(
      () => new Promise<string>((resolve) => (finish = resolve)),
    );
    renderBox({ send });
    await userEvent.type(field(), 'שלום');

    await userEvent.click(submitButton());
    await userEvent.click(submitButton());
    submitButton().focus();
    await userEvent.keyboard('{Enter}');

    expect(send).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish('stored');
    });
  });

  it('cannot send twice even when two submits arrive before the page has drawn the busy state', async () => {
    // `aria-disabled` stops a press only after the next draw; two events of one tick (a double Enter, a script) both see an idle box.
    let finish: (value: string) => void = () => undefined;
    const send = vi.fn<(text: string) => Promise<string>>(
      () => new Promise<string>((resolve) => (finish = resolve)),
    );
    renderBox({ send });
    await userEvent.type(field(), 'שלום');
    const form = screen.getByRole('form', { name: 'התשובה שלכם' });

    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });

    expect(send).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish('stored');
    });
  });

  it('says what is wrong under the field and puts the focus there, without sending: empty', async () => {
    const { send } = renderBox();

    await userEvent.click(submitButton());

    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(field()).toHaveAccessibleDescription(/כתבו הודעה לפני השליחה/);
    expect(field()).toHaveFocus();
    expect(send).not.toHaveBeenCalled();
  });

  it('says the limit when the text is too long, and never cuts it', async () => {
    const { send } = renderBox();
    await userEvent.click(field());
    await userEvent.paste('א'.repeat(2001));

    await userEvent.click(submitButton());

    expect(field()).toHaveValue('א'.repeat(2001));
    expect(field()).toHaveAccessibleDescription(/ארוכה מדי.*2,000 תווים/);
    expect(send).not.toHaveBeenCalled();
  });

  it('refuses a key-shaped text before it leaves, with the sentence under the field', async () => {
    const { send } = renderBox();
    await userEvent.click(field());
    await userEvent.paste(`הנה ${'aB3'.repeat(12)}`);

    await userEvent.click(submitButton());

    expect(field()).toHaveAccessibleDescription(/רצף שנראה כמו מפתח/);
    expect(send).not.toHaveBeenCalled();
  });

  it('takes the error away as soon as the person types again', async () => {
    renderBox();
    await userEvent.click(submitButton());
    expect(field()).toHaveAttribute('aria-invalid', 'true');

    await userEvent.type(field(), 'ש');

    expect(field()).not.toHaveAttribute('aria-invalid');
  });

  describe('when the API refuses', () => {
    const refuse = (error: unknown) => ({ send: () => Promise.reject(error) });

    it('keeps the text, shows an alert and puts the focus in the field, for a network failure', async () => {
      renderBox(refuse(new NetworkError()));
      await userEvent.type(field(), 'שלום');

      await userEvent.click(submitButton());

      expect(await screen.findByRole('alert')).toHaveTextContent(/ההודעה לא נשלחה: אין חיבור לשרת/);
      expect(field()).toHaveValue('שלום');
      expect(field()).toHaveFocus();
      expect(field()).not.toHaveAttribute('readonly');
    });

    it('turns the field read-only with a polite notice for the limit of the day - and only for it', async () => {
      renderBox(refuse(new ApiError(429, 'CONTACT_DAILY_LIMIT', 'x')));
      await userEvent.type(field(), 'שלום');

      await userEvent.click(submitButton());

      expect(await screen.findByRole('status')).toHaveTextContent('הגעתם למגבלת ההודעות להיום');
      expect(field()).toHaveAttribute('readonly');
      expect(field()).toHaveValue('שלום');
      expect(submitButton()).toHaveAttribute('aria-disabled', 'true');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('does not turn the field read-only for the limit per address: it is an ordinary alert', async () => {
      renderBox(refuse(new ApiError(429, 'TOO_MANY_REQUESTS', 'x')));
      await userEvent.type(field(), 'שלום');

      await userEvent.click(submitButton());

      expect(await screen.findByRole('alert')).toHaveTextContent(/יותר מדי בקשות/);
      expect(field()).not.toHaveAttribute('readonly');
      expect(submitButton()).not.toHaveAttribute('aria-disabled', 'true');
    });

    it('does not send again once the limit of the day is reached', async () => {
      const send = vi.fn(() => Promise.reject(new ApiError(429, 'CONTACT_DAILY_LIMIT', 'x')));
      renderBox({ send });
      await userEvent.type(field(), 'שלום');
      await userEvent.click(submitButton());
      await screen.findByRole('status');

      await userEvent.click(submitButton());

      expect(send).toHaveBeenCalledTimes(1);
    });

    it('puts a key-shaped text the API found on the field, as an error under it', async () => {
      renderBox(refuse(new ApiError(400, 'CONTACT_LOOKS_LIKE_SECRET', 'x')));
      await userEvent.type(field(), 'שלום');

      await userEvent.click(submitButton());

      await waitFor(() => expect(field()).toHaveAttribute('aria-invalid', 'true'));
      expect(field()).toHaveFocus();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('says a reply that could not be recorded was not sent, and keeps the text', async () => {
      renderBox(refuse(new ApiError(503, 'REPLY_NOT_RECORDED', 'x')), 'support');
      await userEvent.type(field(), 'שלום');

      await userEvent.click(submitButton());

      expect(await screen.findByRole('alert')).toHaveTextContent(/יומן האבטחה/);
      expect(field()).toHaveValue('שלום');
    });

    it('tells the page when the conversation was closed under the writer, so it loads it again', async () => {
      const { onClosed } = renderBox(
        refuse(new ApiError(409, 'CONTACT_THREAD_CLOSED', 'x')),
        'support',
      );
      await userEvent.type(field(), 'שלום');

      await userEvent.click(submitButton());

      expect(await screen.findByRole('alert')).toHaveTextContent(/טופלה/);
      expect(onClosed).toHaveBeenCalledTimes(1);
    });

    it('can try again after a failure: the next press sends', async () => {
      const send = vi
        .fn<(text: string) => Promise<string>>()
        .mockRejectedValueOnce(new NetworkError())
        .mockResolvedValueOnce('stored');
      const { onSent } = renderBox({ send });
      await userEvent.type(field(), 'שלום');
      await userEvent.click(submitButton());
      await screen.findByRole('alert');

      await userEvent.click(submitButton());

      await waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(field()).toHaveValue('');
    });
  });
});
