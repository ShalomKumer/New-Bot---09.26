import { SidePanel } from '../../../dna/admin/SplitView.js';
import { Flag } from '../../../dna/ui/feedback/Flag.js';
import { MessageBody, type MessageBodyProps } from './MessageBody.js';
import { topicLabel } from './messageDisplay.js';

/** The id of the reader, which the rows of the list control. */
export const INBOX_READER_ID = 'inbox-reader';
const HEADING_ID = 'inbox-reader-heading';

/**
 * The open message beside the list, on a wide screen (docs/design/admin.md, round 3): the topic as its heading, and then what the card
 * of the phone shows. It keeps to the height of the window and scrolls inside, so a long message never takes "סימון כטופלה" out of reach.
 * It holds no form (rule 22 of docs/design.md); the reply box of the conversation, in the next branch, will make it a panel that is not sticky.
 */
export const MessageReader = (props: MessageBodyProps) => (
  <SidePanel id={INBOX_READER_ID} labelledBy={HEADING_ID} scrolls>
    <h2 id={HEADING_ID} className="flex flex-wrap items-center gap-2 text-lead font-semibold">
      {topicLabel(props.message.topic)}
      {props.message.state === 'handled' && <Flag kind="ok">טופלה</Flag>}
    </h2>
    <MessageBody {...props} />
  </SidePanel>
);
