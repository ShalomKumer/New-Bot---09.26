import { Link } from 'react-router';
import type { AdminMessage } from '../../../api/adminMessagesClient.js';
import { PickRow, rowClassName } from '../../../dna/lists/PickRow.js';
import { SupportFlag } from '../../../dna/conversation/ThreadFlag.js';
import { Moment } from '../../../dna/ui/Moment.js';
import { INBOX_READER_ID, firstLineOf, supportFlagOf, topicLabel } from './messageDisplay.js';
import { Sender } from './Sender.js';

/**
 * What a row of the inbox holds, in a button on a wide screen and in a link on a phone (rule 18 of docs/design.md). Words only: the topic
 * and when the last message came, who wrote, the first line as plain text, and whose turn it is in words and an icon.
 */
const MessageRowBody = ({ message }: { readonly message: AdminMessage }) => {
  const flag = supportFlagOf(message);
  return (
    <>
      <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="flex flex-wrap items-center gap-2 font-semibold">
          {topicLabel(message.topic)}
          {flag !== null && <SupportFlag flag={flag} />}
        </span>
        <span className="text-small text-muted">
          <Moment iso={message.lastAt} />
        </span>
      </span>
      <span className="text-small">
        <Sender from={message.from} linked={false} />
      </span>
      {/* One line, cut at the end of the row; the whole text is in the reader. */}
      <span className="truncate text-muted">{firstLineOf(message)}</span>
    </>
  );
};

/** A row of the wide screen's list: a button that chooses what the reader shows. Choosing is not marking anything handled. */
export const MessageRow = ({
  message,
  selected,
  onPick,
}: {
  readonly message: AdminMessage;
  readonly selected: boolean;
  readonly onPick: () => void;
}) => (
  <PickRow
    id={`message-${message.id}`}
    selected={selected}
    controls={INBOX_READER_ID}
    onPick={onPick}
  >
    <MessageRowBody message={message} />
  </PickRow>
);

/**
 * A row of a phone's list: a link to the page of the message (`/admin/messages/:id`), which replaces the cards of the approved inbox - a
 * conversation with a box is not a card. Its id is the one the row of the wide screen has, so the focus finds the same message in both.
 */
export const MessageLinkRow = ({ message }: { readonly message: AdminMessage }) => (
  <li>
    <Link
      id={`message-${message.id}`}
      to={`/admin/messages/${message.id}`}
      className={rowClassName()}
    >
      <MessageRowBody message={message} />
    </Link>
  </li>
);
