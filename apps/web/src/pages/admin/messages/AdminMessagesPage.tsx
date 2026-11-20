import { useEffect, useRef } from 'react';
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
import { MessageReader } from './MessageReader.js';
import { MessageCard } from './MessageCard.js';
import { MessageRow } from './MessageRow.js';
import { StateTabs } from './StateTabs.js';
import { INBOX_READER_ID, topicLabel, whoOf } from './messageDisplay.js';
import { useAdminMessagesPage } from './useAdminMessagesPage.js';

/**
 * The operator's inbox (docs/design/admin.md, round 3, "The inbox"): what people wrote from the contact page, the open ones first. On a
 * wide screen it is the list of people turned into a reader - rows beside the open message; on a phone each message is a whole card. The
 * filter lives in the address; the one action marks a message handled and changes nothing else, and is not asked (rule 21).
 */
export const AdminMessagesPage = () => {
  const { handling, rowError, current, loadingMore, moreError, loadMore, markHandled, showing } =
    useAdminMessagesPage();
  const wide = useWideScreen();
  const announce = useAnnounce();
  const messages = current?.messages ?? [];
  const { selectedId, select } = useListSelection(messages.map((message) => message.id));
  // The same message has a row on a wide screen and a card on a phone, with the same id; the reader holds no id of its own, so a control
  // in it stands for the message it shows.
  const keepFocus = useKeepFocusAcrossSwitch(wide, (element) =>
    element.closest('#' + INBOX_READER_ID) !== null && selectedId !== null
      ? `message-${selectedId}`
      : (element.closest<HTMLElement>('[id^="message-"]')?.id ?? null),
  );
  const selected = messages.find((message) => message.id === selectedId);
  // What is chosen NOW, for an answer that arrives later: a message marked handled gives its place to the next only if it was still the one shown.
  const chosenNow = useRef(selectedId);
  useEffect(() => {
    chosenNow.current = selectedId;
  });

  /** What a reader or a card shows for one message: the message, whether it is being marked, its error, and the way to mark it. */
  const bodyOf = (message: (typeof messages)[number]) => ({
    message,
    busy: handling === message.id,
    error: rowError?.id === message.id ? rowError.text : null,
    // Once it is handled the next one is chosen (the focus goes to it), and the one thing said aloud is that it was handled.
    onHandled: (id: string) =>
      void markHandled(id, (nextId) => {
        if (nextId !== null && chosenNow.current === id) select(nextId);
      }),
  });

  return (
    <AdminPage title="פניות">
      <StateTabs showing={showing} />

      <Alert tone="info" silent>
        כתובת של מי שכתב בלי להתחבר לא אומתה. אל תשנו דבר בחשבון על סמך פנייה כזו: השיבו לכתובת
        שרשומה בחשבון, ובדקו שהכותב הוא הבעלים. כל צפייה בתיבה נרשמת ביומן האבטחה.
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
          <p className="text-small text-muted">
            מוצגות {messages.length} פניות{current.nextCursor === null ? '' : ' · יש עוד'}
          </p>
          <div {...keepFocus}>
            <SplitView
              wide={wide}
              list={
                wide ? (
                  <RowsCard label="הפניות">
                    {messages.map((message) => (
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
                    ))}
                  </RowsCard>
                ) : (
                  <ul role="list" aria-label="הפניות" className="flex flex-col gap-3">
                    {messages.map((message) => (
                      <MessageCard key={message.id} {...bodyOf(message)} />
                    ))}
                  </ul>
                )
              }
              // Keyed by the message: a long one that was read to its end does not leave the next one opening at its end.
              panel={
                selected === undefined ? null : (
                  <MessageReader key={selected.id} {...bodyOf(selected)} />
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
