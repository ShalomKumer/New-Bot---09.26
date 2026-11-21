import type { PersonReply, PersonThread } from '../../api/threadsClient.js';
import { PERSON_THREAD } from '../../conversation/content.js';
import { useReplyBox } from '../../conversation/useReplyBox.js';
import { useThreadsClient } from '../../contexts/ThreadsClientContext.js';
import { LegalLink } from '../../dna/form/LegalLink.js';
import { ClockIcon, InfoCircleIcon, ShieldIcon } from '../../dna/icons/icons.js';
import { ReplyBox } from '../../dna/conversation/ReplyBox.js';
import { ReplyNote } from '../../dna/conversation/ReplyNote.js';
import { PersonFlag } from '../../dna/conversation/ThreadFlag.js';
import { Thread } from '../../dna/conversation/Thread.js';
import { ThreadHeading } from '../../dna/conversation/ThreadHeading.js';
import { threadFlag, topicTitle, waitsForSupport } from './threadDisplay.js';

export interface PersonReaderProps {
  readonly thread: PersonThread;
  /** 1 on the page of one conversation, 2 in the reader beside the list. */
  readonly level: 1 | 2;
  /** The id of the heading, for the panel's name and for whoever puts the focus on it. */
  readonly headingId: string;
  /** The person's line was stored: whoever holds the conversation adds it. */
  readonly onReplied: (threadId: string, reply: PersonReply) => void;
}

/**
 * One conversation as the person sees it, in the reader and on its own page: the heading with its state, the messages, a note while it
 * waits (no promised time, and a bot can be stopped without waiting), and the box. In a closed conversation the box says that a new
 * message opens it again; once the reply is stored the conversation is open and the note and the label go with it. The box is keyed
 * by the conversation, so what was typed for one is never sent to another.
 */
export const PersonReader = ({ thread, level, headingId, onReplied }: PersonReaderProps) => {
  const threads = useThreadsClient();
  const box = useReplyBox({
    side: 'person',
    send: (text) => threads.reply(thread.id, text),
    onSent: (reply) => onReplied(thread.id, reply),
  });
  const closed = thread.state === 'handled';

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ThreadHeading
        level={level}
        id={headingId}
        title={topicTitle(thread.topic)}
        flag={<PersonFlag flag={threadFlag(thread)} />}
        openedAt={thread.at}
        count={thread.messages.length}
      />
      <Thread
        entries={thread.messages}
        names={{ person: PERSON_THREAD.you, support: PERSON_THREAD.support }}
        label={PERSON_THREAD.entriesLabel}
      />
      {waitsForSupport(thread) && (
        <p className="flex items-start gap-2.5 text-small text-muted">
          <ClockIcon className="mt-0.5" />
          <span>{PERSON_THREAD.waiting}</span>
        </p>
      )}
      <ReplyBox
        label={closed ? PERSON_THREAD.boxLabelClosed : PERSON_THREAD.boxLabel}
        hint={PERSON_THREAD.hint}
        value={box.value}
        onChange={box.change}
        onSubmit={() => void box.submit()}
        submitLabel={PERSON_THREAD.send}
        sendingLabel={PERSON_THREAD.sending}
        status={box.status}
        fieldError={box.fieldError}
        alert={box.alert}
        textareaRef={box.textareaRef}
        notice={
          closed ? <ReplyNote icon={InfoCircleIcon}>{PERSON_THREAD.closed}</ReplyNote> : undefined
        }
        notes={
          <>
            <ReplyNote icon={ShieldIcon}>{PERSON_THREAD.supportNote}</ReplyNote>
            <ReplyNote icon={InfoCircleIcon}>
              {PERSON_THREAD.keptNote}
              <LegalLink document="privacy">{PERSON_THREAD.policy}</LegalLink>.
            </ReplyNote>
          </>
        }
      />
    </div>
  );
};
