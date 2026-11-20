import { Flag } from '../../../dna/ui/feedback/Flag.js';
import { MessageBody, type MessageBodyProps } from './MessageBody.js';
import { topicLabel } from './messageDisplay.js';

/**
 * One message as a whole card, on a phone (docs/design/admin.md, round 3, "The inbox"): the topic, and everything the reader beside the
 * list shows on a wide screen. It is not in the tab order, but it can take the focus: after one is marked handled, the next gets it.
 * Its id is the one the row of the wide screen has, so the focus finds the same message in both drawings.
 */
export const MessageCard = (props: MessageBodyProps) => (
  <li
    id={`message-${props.message.id}`}
    tabIndex={-1}
    className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5 shadow-(--sh-card) focus-visible:outline-offset-2"
  >
    <p className="flex flex-wrap items-center gap-2">
      <span className="font-semibold">{topicLabel(props.message.topic)}</span>
      {props.message.state === 'handled' && <Flag kind="ok">טופלה</Flag>}
    </p>
    <MessageBody {...props} />
  </li>
);
