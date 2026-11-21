import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import type { AdminThread } from '../../../api/adminMessagesClient.js';
import { AdminPage } from '../../../dna/admin/AdminPage.js';
import { RowsCard } from '../../../dna/admin/RowsCard.js';
import { SplitView } from '../../../dna/admin/SplitView.js';
import { LoadingState } from '../../../dna/system/LoadingState.js';
import { Button } from '../../../dna/ui/buttons/Button.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { useAnnounce } from '../../../contexts/AnnouncerContext.js';
import { useKeepFocusAcrossSwitch } from '../../../hooks/useKeepFocusAcrossSwitch.js';
import { useListSelection } from '../../../hooks/useListSelection.js';
import { useWideScreen } from '../../../hooks/useWideScreen.js';
import { handoffOf } from '../../../lib/focusHandoff.js';
import { MessageReader } from './MessageReader.js';
import { MessageLinkRow, MessageRow } from './MessageRow.js';
import { StateTabs } from './StateTabs.js';
import { INBOX_READER_ID, isThreadable, topicLabel, whoOf } from './messageDisplay.js';
import { useAdminMessagesPage } from './useAdminMessagesPage.js';
import { useAdminThread } from './useAdminThread.js';

/**
 * The operator's inbox (docs/design/admin.md, round 3, and docs/design/support-thread.md, round 2): what people wrote from the contact
 * page and the conversations that follow, the open ones first, the latest message on top. On a wide screen it is a list beside a reader
 * with the conversation and its box; on a phone each row is a link to the page of the message. The filter lives in the address. The
 * two writes are the support's reply and "סימון כטופלה": neither changes anything in an account, and "סימון כטופלה" is not asked (rule 21).
 * The first row is chosen when the page opens, so on a wide screen its conversation is opened - and that look is recorded in the log - at
 * once: it is on the screen.
 */
export const AdminMessagesPage = () => {
  const {
    handling,
    rowError,
    current,
    loadingMore,
    moreError,
    loadMore,
    markHandled,
    patchMessage,
    showing,
  } = useAdminMessagesPage();
  const wide = useWideScreen();
  const announce = useAnnounce();
  const location = useLocation();
  const messages = current?.messages ?? [];
  const { selectedId, select } = useListSelection(messages.map((message) => message.id));
  // The same message has a row on a wide screen and a row on a phone, with the same id; the reader holds no id of its own, so a control
  // in it stands for the message it shows.
  const keepFocus = useKeepFocusAcrossSwitch(wide, (element) =>
    element.closest('#' + INBOX_READER_ID) !== null && selectedId !== null
      ? `message-${selectedId}`
      : (element.closest<HTMLElement>('[id^="message-"]')?.id ?? null),
  );
  const selected = messages.find((message) => message.id === selectedId);
  const conversation = selected !== undefined && isThreadable(selected);
  // Opening a conversation is a look that is recorded before it is answered: asked for once for each message, only on a wide screen
  // (a phone opens nothing it did not choose), and only for a message that has a conversation.
  // The list that was loaded is the scope of what was read: a list loaded again starts afresh (a message marked handled, or one the person wrote
  // into since, is read again when it is opened from it).
  const reader = useAdminThread(
    wide && conversation ? selected.id : null,
    patchMessage,
    location.key,
  );
  // What is chosen NOW, for an answer that arrives later: a message marked handled gives its place to the next only if it was still the one shown.
  const chosenNow = useRef(selectedId);
  useEffect(() => {
    chosenNow.current = selectedId;
  });

  // Back from the page of one message: the row that was left takes the focus once the list is there (RouteFocus leaves it alone). A row that
  // is not in the list gives it to the heading, so it is never lost.
  const handoff = handoffOf(location.state);
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (handoff === null || current === null || handled.current === location.key) return;
    handled.current = location.key;
    (
      document.getElementById(`message-${handoff}`) ??
      document.querySelector<HTMLElement>('main h1')
    )?.focus();
  }, [handoff, current, location.key]);

  return (
    <AdminPage title="פניות">
      <StateTabs showing={showing} />

      <Alert tone="info" silent>
        כתובת של מי שכתב בלי להתחבר לא אומתה. אל תשנו דבר בחשבון על סמך פנייה כזו: השיבו לכתובת
        שרשומה בחשבון, ובדקו שהכותב הוא הבעלים. כל צפייה בתיבה, וכל תשובה, נרשמות ביומן האבטחה.
      </Alert>

      {current === null && <LoadingState />}

      {current !== null && current.error !== null && <Alert tone="error">{current.error}</Alert>}

      {current !== null && current.error === null && messages.length === 0 && (
        <p className="text-muted">
          {showing === 'open' ? 'אין פניות פתוחות.' : 'אין פניות שטופלו.'}
        </p>
      )}

      {current !== null && messages.length > 0 && (
        <>
          {/* Plain text, not a live region: the page says how many it found once, when it loads. */}
          <p className="text-small text-muted">
            מוצגות {messages.length} פניות{current.nextCursor === null ? '' : ' · יש עוד'}
          </p>
          <div {...keepFocus}>
            <SplitView
              wide={wide}
              layout="reader"
              list={
                <RowsCard label="הפניות">
                  {messages.map((message) =>
                    wide ? (
                      <MessageRow
                        key={message.id}
                        message={message}
                        selected={message.id === selectedId}
                        onPick={() => {
                          select(message.id);
                          announce(
                            `הפנייה נפתחה: ${topicLabel(message.topic)} מאת ${whoOf(message.from)}`,
                          );
                        }}
                      />
                    ) : (
                      <MessageLinkRow key={message.id} message={message} />
                    ),
                  )}
                </RowsCard>
              }
              // Keyed by the message: what was typed for one is never sent as the answer to the next.
              panel={
                selected === undefined ? null : (
                  <MessageReader
                    key={selected.id}
                    // A message with no conversation (a visitor's, a deleted account's) is whole in its row: nothing to ask for.
                    view={
                      conversation
                        ? reader.view
                        : { status: 'ready', thread: { ...selected, messages: [] } as AdminThread }
                    }
                    busy={handling === selected.id}
                    error={rowError?.id === selected.id ? rowError.text : null}
                    // Once it is handled the next one is chosen (the focus goes to it), and the one thing said aloud is that it was handled.
                    onHandled={(id) =>
                      void markHandled(id, (nextId) => {
                        if (nextId !== null && chosenNow.current === id) select(nextId);
                      })
                    }
                    onReplied={reader.replied}
                    onReload={reader.reload}
                    onRetry={reader.retry}
                  />
                )
              }
            />
          </div>
        </>
      )}

      {moreError !== null && <Alert tone="error">{moreError}</Alert>}

      {current !== null && current.nextCursor !== null && (
        <div className="flex justify-center">
          <Button variant="outline" loading={loadingMore} onClick={() => void loadMore()}>
            טעינת עוד פניות
          </Button>
        </div>
      )}
    </AdminPage>
  );
};
