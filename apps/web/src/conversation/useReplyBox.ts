import { useRef, useState } from 'react';
import { useAnnounce } from '../contexts/AnnouncerContext.js';
import { REPLY_SENT } from './content.js';
import { failureOf } from './failure.js';
import { validateReply, type ReplySide } from './replyValidation.js';

/** What the box is doing: free, holding a send in flight, or turned read-only because the limit of the day is used. */
export type ReplyBoxStatus = 'idle' | 'sending' | 'limit';

/** A note above the field: an error interrupts (`alert`), the limit of the day informs (`status`). */
export interface ReplyBoxAlert {
  readonly tone: 'error' | 'info';
  readonly text: string;
}

export interface UseReplyBoxOptions<Result> {
  readonly side: ReplySide;
  /** Sends the text, trimmed and checked; resolves with what the API stored. */
  readonly send: (text: string) => Promise<Result>;
  /** The reply is stored: the page adds it to the conversation. Said aloud by the box itself ("התשובה נשלחה"). */
  readonly onSent: (result: Result) => void;
  /** The conversation was closed under the writer (409): the page loads it again, so the box and the note match what is true. */
  readonly onClosed?: () => void;
}

/**
 * The state and the acts of a reply box, for both sides (docs/design/support-thread.md, "For stage 4"): the text and its checks, a send
 * that cannot start twice - `aria-disabled` stops no click on its own, and each duplicate would cost one of the 50 replies of the day, and
 * on the operator's side an entry of the log - and what each answer of the API means. After a send the box is empty, the focus stays
 * where it was and the announcer says so; after a failure the text stays and the focus goes to the field (a key-shaped text: with its
 * error under it). The limit of the day - and only it - makes the field read-only.
 */
export const useReplyBox = <Result>({
  side,
  send,
  onSent,
  onClosed,
}: UseReplyBoxOptions<Result>) => {
  const announce = useAnnounce();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const inFlight = useRef(false);
  const [value, setValue] = useState('');
  const [status, setStatus] = useState<ReplyBoxStatus>('idle');
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);
  const [alert, setAlert] = useState<ReplyBoxAlert | undefined>(undefined);

  const change = (next: string) => {
    setValue(next);
    setFieldError(undefined);
  };

  const submit = async () => {
    if (inFlight.current || status === 'limit') return;
    const problem = validateReply(value, side);
    if (problem !== undefined) {
      setAlert(undefined);
      setFieldError(problem);
      textareaRef.current?.focus();
      return;
    }

    inFlight.current = true;
    setStatus('sending');
    setAlert(undefined);
    setFieldError(undefined);
    let next: ReplyBoxStatus = 'idle';
    try {
      const result = await send(value.trim());
      setValue('');
      onSent(result);
      announce(REPLY_SENT);
    } catch (error: unknown) {
      const failure = failureOf(error, side);
      if (failure.kind === 'secret') {
        setFieldError(failure.text);
      } else if (failure.kind === 'limit') {
        next = 'limit';
        setAlert({ tone: 'info', text: failure.text });
      } else {
        setAlert({ tone: 'error', text: failure.text });
        if (failure.kind === 'closed') onClosed?.();
      }
      textareaRef.current?.focus();
    } finally {
      inFlight.current = false;
      setStatus(next);
    }
  };

  return { value, change, status, fieldError, alert, textareaRef, submit };
};
