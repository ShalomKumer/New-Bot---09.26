import type { AdminMessage } from '../../../api/adminMessagesClient.js';
import { PickRow } from '../../../dna/admin/PickRow.js';
import { Flag } from '../../../dna/ui/feedback/Flag.js';
import { Moment } from '../../../dna/ui/Moment.js';
import { INBOX_READER_ID } from './MessageReader.js';
import { firstLineOf, topicLabel } from './messageDisplay.js';
import { Sender } from './Sender.js';

/**
 * One message as a row of the wide screen's list (rule 18 of docs/design.md): a button that chooses what the reader shows. It holds words
 * only: the topic and when, who wrote, the first line as plain text, and the flags. Choosing is not marking anything handled.
 */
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
    <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <span className="flex flex-wrap items-center gap-2 font-semibold">
        {topicLabel(message.topic)}
        {message.state === 'handled' && <Flag kind="ok">טופלה</Flag>}
      </span>
      <span className="text-small text-muted">
        <Moment iso={message.at} />
      </span>
    </span>
    <span className="text-small">
      <Sender from={message.from} linked={false} />
    </span>
    {/* One line, cut at the end of the row; the whole text is in the reader. */}
    <span className="truncate text-muted">{firstLineOf(message)}</span>
  </PickRow>
);
