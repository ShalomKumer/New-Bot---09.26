import { useState } from 'react';
import { useParams } from 'react-router';
import { describeError } from '../../../api/messages.js';
import { useAdminMessagesClient } from '../../../contexts/AdminMessagesClientContext.js';
import { useAnnounce } from '../../../contexts/AnnouncerContext.js';
import { useAdminThread } from './useAdminThread.js';

/** The id of the heading of the page of one message: the way back from "marking handled" gives the focus to it. */
export const THREAD_PAGE_HEADING_ID = 'admin-thread-heading';

/**
 * The state of the page of one message (a phone): the conversation, asked for once - that look is recorded in the log - and the two writes.
 * "סימון כטופלה" keeps the operator on the page: the box goes, the note that the person's next message opens it again takes its place, and
 * the focus goes to the heading, because the button that was pressed is gone. It cannot be pressed twice.
 */
export const useAdminThreadPage = () => {
  const { id = '' } = useParams();
  const client = useAdminMessagesClient();
  const announce = useAnnounce();
  const thread = useAdminThread(id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const markHandled = async (messageId: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const done = await client.markHandled(messageId);
      thread.markedHandled(messageId, done.handledAt);
      announce('הפנייה סומנה כטופלה');
      document.getElementById(THREAD_PAGE_HEADING_ID)?.focus();
    } catch (failure: unknown) {
      setError(describeError(failure));
    } finally {
      setBusy(false);
    }
  };

  return { id, ...thread, busy, error, markHandled };
};
