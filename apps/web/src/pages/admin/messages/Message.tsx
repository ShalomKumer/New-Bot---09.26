import type { AdminMessage } from '../../../api/adminMessagesClient.js';
import { Alert } from '../../../components/ui/Alert.js';
import { Badge } from '../../../components/ui/Badge.js';
import { Button } from '../../../components/ui/Button.js';
import { Moment } from '../../../components/ui/Moment.js';
import { topicLabel, LINK, REPLY_SUBJECT, whoOf } from './messageDisplay.js';
import { Sender } from './Sender.js';

/**
 * One message in the operator's inbox: the topic, who sent it, the text as typed, when, and the
 * ways to answer it or mark it handled.
 */
export const Message = ({
  message,
  busy,
  error,
  onHandled,
}: {
  readonly message: AdminMessage;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onHandled: (id: string) => void;
}) => {
  const address = message.from.email;
  return (
    <li
      id={`message-${message.id}`}
      // Not in the tab order, but it can take the focus: after one is marked handled, the next gets it.
      tabIndex={-1}
      className="flex flex-col gap-2 rounded-xl border border-line p-4 outline-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{topicLabel(message.topic)}</span>
        {message.state === 'handled' && <Badge tone="good">טופלה</Badge>}
      </p>
      <Sender from={message.from} />
      {/* The text as typed: plain text, never markup and never turned into links. Each line has a direction of its
          own - a message that mixes Hebrew and English lines would otherwise read the second language backwards. */}
      <p className="flex flex-col whitespace-pre-wrap break-words leading-7">
        {message.message.split('\n').map((line, index) => (
          // The lines of one text, in a fixed order: the position is their identity.
          <span key={index} dir="auto" className="block min-h-7">
            {line.replace(/\r$/, '')}
          </span>
        ))}
      </p>
      <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-ink-muted">
        <Moment iso={message.at} />
        {message.handledAt !== null && (
          <span>
            טופלה <Moment iso={message.handledAt} />
          </span>
        )}
      </p>
      {error !== null && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap items-center gap-x-4">
        {address !== null && (
          <a
            href={`mailto:${encodeURIComponent(address).replace('%40', '@')}?subject=${encodeURIComponent(REPLY_SUBJECT)}`}
            className={`${LINK} inline-flex h-11 items-center px-3 text-sm font-medium`}
          >
            השב במייל
          </a>
        )}
        {message.state === 'open' && (
          <Button
            variant="secondary"
            loading={busy}
            aria-label={`סימון כטופלה: ${topicLabel(message.topic)} מאת ${whoOf(message.from)}`}
            onClick={() => onHandled(message.id)}
          >
            סימון כטופלה
          </Button>
        )}
      </div>
    </li>
  );
};
