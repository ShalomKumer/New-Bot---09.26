import type { AdminThread, SupportReply } from '../../../api/adminMessagesClient.js';
import { SUPPORT_THREAD } from '../../../conversation/content.js';
import { useReplyBox } from '../../../conversation/useReplyBox.js';
import { useAdminMessagesClient } from '../../../contexts/AdminMessagesClientContext.js';
import { PlainText } from '../../../dna/admin/PlainText.js';
import { ReplyBox } from '../../../dna/conversation/ReplyBox.js';
import { ReplyNote } from '../../../dna/conversation/ReplyNote.js';
import { SupportFlag } from '../../../dna/conversation/ThreadFlag.js';
import { Thread } from '../../../dna/conversation/Thread.js';
import { ThreadHeading } from '../../../dna/conversation/ThreadHeading.js';
import { InfoCircleIcon, ShieldIcon } from '../../../dna/icons/icons.js';
import { Button } from '../../../dna/ui/buttons/Button.js';
import { textActionClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { Moment } from '../../../dna/ui/Moment.js';
import { isThreadable, replyHref, supportFlagOf, topicLabel, whoOf } from './messageDisplay.js';
import { Sender } from './Sender.js';

export interface SupportReaderProps {
  /** The message and, for an account, its conversation (`messages` is empty for a message that has none). */
  readonly thread: AdminThread;
  /** 1 on the page of one message (a phone), 2 in the reader beside the list. */
  readonly level: 1 | 2;
  readonly headingId: string;
  /** "סימון כטופלה" is in flight, and what it said when it failed. */
  readonly busy: boolean;
  readonly error: string | null;
  readonly onHandled: (id: string) => void;
  /** The support's reply was stored: whoever holds the conversation adds it. */
  readonly onReplied: (id: string, reply: SupportReply) => void;
  /** The message was closed under the reply that was being written: whoever holds the conversation asks for it again. */
  readonly onReload: () => void;
}

/**
 * One message of the inbox as the operator reads it (docs/design/support-thread.md, round 2): the topic and whose turn it is, who wrote,
 * the conversation and its box - or, for a visitor's message, the text and the note that the answer is by mail - then "סימון כטופלה" and
 * the reply by mail. For the reader beside the list and for the page of one message. The one filled button is "שליחת תשובה" (rule 9):
 * "סימון כטופלה" stays an outline, comes after the box and asks nothing (rule 21). A handled message has no box, and says that the
 * person's next message opens it again. A reply is recorded in the security log before it is sent, so a record that fails is a reply that
 * is not sent, and the text stays in the box. The operator changes nothing in an account because of a message.
 */
export const SupportReader = ({
  thread,
  level,
  headingId,
  busy,
  error,
  onHandled,
  onReplied,
  onReload,
}: SupportReaderProps) => {
  const admin = useAdminMessagesClient();
  const box = useReplyBox({
    side: 'support',
    send: (text) => admin.reply(thread.id, text),
    onSent: (reply) => onReplied(thread.id, reply),
    onClosed: onReload,
  });
  const conversation = isThreadable(thread);
  const open = thread.state === 'open';
  const flag = supportFlagOf(thread);
  const address = thread.from.email;
  // The person's first message is the first line; what the support and the person wrote after it follows.
  const entries = [
    { by: 'person' as const, text: thread.message, at: thread.at },
    ...thread.messages,
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ThreadHeading
        level={level}
        id={headingId}
        title={topicLabel(thread.topic)}
        flag={flag === null ? null : <SupportFlag flag={flag} />}
        openedAt={thread.at}
        count={conversation ? entries.length : undefined}
      />
      <p>
        <Sender from={thread.from} linked />
      </p>
      {conversation ? (
        <Thread
          entries={entries}
          names={{ person: SUPPORT_THREAD.client, support: SUPPORT_THREAD.support }}
          label={SUPPORT_THREAD.entriesLabel}
        />
      ) : (
        <PlainText text={thread.message} />
      )}
      {!conversation && open && address !== null && (
        <ReplyNote icon={InfoCircleIcon}>{SUPPORT_THREAD.visitor}</ReplyNote>
      )}
      {conversation && open && (
        <ReplyBox
          label={SUPPORT_THREAD.boxLabel}
          hint={SUPPORT_THREAD.hint}
          value={box.value}
          onChange={box.change}
          onSubmit={() => void box.submit()}
          submitLabel={SUPPORT_THREAD.send}
          sendingLabel={SUPPORT_THREAD.sending}
          status={box.status}
          fieldError={box.fieldError}
          alert={box.alert}
          textareaRef={box.textareaRef}
          notes={
            <>
              <ReplyNote icon={ShieldIcon}>{SUPPORT_THREAD.replyNote}</ReplyNote>
              <ReplyNote icon={InfoCircleIcon}>{SUPPORT_THREAD.logNote}</ReplyNote>
            </>
          }
        />
      )}
      {conversation && !open && (
        <ReplyNote icon={InfoCircleIcon}>{SUPPORT_THREAD.closed}</ReplyNote>
      )}
      {thread.handledAt !== null && (
        <p className="text-small text-muted">
          טופלה <Moment iso={thread.handledAt} />
        </p>
      )}
      {error !== null && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap items-center gap-x-4">
        {open && (
          <Button
            variant="outline"
            loading={busy}
            aria-label={`סימון כטופלה: ${topicLabel(thread.topic)} מאת ${whoOf(thread.from)}`}
            onClick={() => onHandled(thread.id)}
          >
            סימון כטופלה
          </Button>
        )}
        {address !== null && (
          <a href={replyHref(address)} className={textActionClassName('link')}>
            השב במייל
          </a>
        )}
      </div>
    </div>
  );
};
