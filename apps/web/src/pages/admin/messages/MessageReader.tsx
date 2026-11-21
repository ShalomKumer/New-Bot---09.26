import type { AdminThread } from '../../../api/adminMessagesClient.js';
import { describeError, NOT_FOUND_MESSAGE } from '../../../api/messages.js';
import { SidePanel } from '../../../dna/admin/SplitView.js';
import { LoadingState } from '../../../dna/system/LoadingState.js';
import { TextButton } from '../../../dna/ui/buttons/TextButton.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { INBOX_READER_ID } from './messageDisplay.js';
import { SupportReader, type SupportReaderProps } from './SupportReader.js';
import type { AdminThreadView } from './useAdminThread.js';

export const READER_HEADING_ID = 'inbox-reader-heading';

export interface MessageReaderProps extends Omit<
  SupportReaderProps,
  'thread' | 'level' | 'headingId'
> {
  /** What the conversation of the chosen message is: a message with none is `ready` at once. */
  readonly view: AdminThreadView;
  /** For a reader that could not load: asks again. */
  readonly onRetry: () => void;
}

/**
 * The open message beside the list, on a wide screen (docs/design/support-thread.md, round 2): the conversation and its box. **A panel that
 * holds a form is never sticky and never scrolls inside itself** (rule 22 of docs/design.md): a conversation taller than the screen would
 * hide the box, so the panel grows with it and the page scrolls. It is named by its heading, which is there in every state.
 */
export const MessageReader = ({ view, onRetry, ...reader }: MessageReaderProps) => (
  <SidePanel id={INBOX_READER_ID} labelledBy={READER_HEADING_ID} sticky={false}>
    {view.status === 'ready' ? (
      <SupportReader
        thread={view.thread as AdminThread}
        level={2}
        headingId={READER_HEADING_ID}
        {...reader}
      />
    ) : (
      <>
        <h2 id={READER_HEADING_ID} className="sr-only">
          הפנייה הנבחרת
        </h2>
        {view.status === 'loading' && <LoadingState onRefresh={onRetry} />}
        {view.status === 'notFound' && <Alert tone="error">{NOT_FOUND_MESSAGE}</Alert>}
        {view.status === 'error' && (
          <>
            <Alert tone="error">{describeError(view.error)}</Alert>
            <TextButton onClick={onRetry}>נסו שוב</TextButton>
          </>
        )}
      </>
    )}
  </SidePanel>
);
