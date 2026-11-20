import type { AdminMessage } from '../../../api/adminMessagesClient.js';
import { PlainText } from '../../../dna/admin/PlainText.js';
import { Button } from '../../../dna/ui/buttons/Button.js';
import { textActionClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { Moment } from '../../../dna/ui/Moment.js';
import { replyHref, topicLabel, whoOf } from './messageDisplay.js';
import { Sender } from './Sender.js';

export interface MessageBodyProps {
  readonly message: AdminMessage;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onHandled: (id: string) => void;
}

/**
 * What a message holds, for the reader on a wide screen and for the card on a phone: who sent it, the text as typed (plain text, never
 * markup and never links), when, and the two ways on - a reply by mail, where there is an address, and "סימון כטופלה", which only an open
 * message has. The button's name says which message it is for, so two of them are never the same words.
 */
export const MessageBody = ({ message, busy, error, onHandled }: MessageBodyProps) => {
  const address = message.from.email;
  return (
    <>
      <p>
        <Sender from={message.from} linked />
      </p>
      <PlainText text={message.message} />
      <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-small text-muted">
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
          <a href={replyHref(address)} className={textActionClassName('link', '-ms-2.5')}>
            השב במייל
          </a>
        )}
        {message.state === 'open' && (
          <Button
            variant="outline"
            loading={busy}
            aria-label={`סימון כטופלה: ${topicLabel(message.topic)} מאת ${whoOf(message.from)}`}
            onClick={() => onHandled(message.id)}
          >
            סימון כטופלה
          </Button>
        )}
      </div>
    </>
  );
};
