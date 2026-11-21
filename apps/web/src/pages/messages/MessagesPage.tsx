import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router';
import { describeError } from '../../api/messages.js';
import { PERSON_THREAD } from '../../conversation/content.js';
import { RowsCard } from '../../dna/admin/RowsCard.js';
import { rowClassName, PickRow } from '../../dna/admin/PickRow.js';
import { SidePanel, SplitView } from '../../dna/admin/SplitView.js';
import { PageShell } from '../../dna/shell/PageShell.js';
import { LoadingState } from '../../dna/system/LoadingState.js';
import { PageLoadError } from '../../dna/system/PageLoadError.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { buttonClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { useKeepFocusAcrossSwitch } from '../../hooks/useKeepFocusAcrossSwitch.js';
import { handoffOf } from '../../lib/focusHandoff.js';
import { EmptyThreads } from './EmptyThreads.js';
import { PersonReader } from './PersonReader.js';
import { ThreadRowBody } from './ThreadRowBody.js';
import { threadsCount } from './threadDisplay.js';
import { useMessagesPage } from './useMessagesPage.js';

const READER_ID = 'reader';
const READER_HEADING_ID = 'reader-h';

/**
 * "הפניות שלי" (docs/design/support-thread.md, layout 1): the person's conversations as a list, and on a wide screen the open one beside
 * it - the same list and reader as the operator's inbox. On a phone the list is the page and a row is a link to the page of one
 * conversation. The orange is "שליחה" in the box, the only one on the screen; in the empty state "פנייה חדשה" is the orange, because it
 * is then the only act. The panel that holds the box is never sticky: a conversation taller than the screen would hide its last field.
 */
export const MessagesPage = () => {
  const { wide, list, rows, nextCursor, selectedId, pick, more, loadMore, retry, reader } =
    useMessagesPage();
  const location = useLocation();
  const keepFocus = useKeepFocusAcrossSwitch(
    wide,
    (element) => element.closest<HTMLElement>('[id^="thread-"]')?.id ?? null,
  );

  // Back from a conversation's page: the row that was left takes the focus once the list is there (RouteFocus leaves it alone). A row that
  // is not on the first page - or a list that did not load - gives it to the heading instead, so it is never lost.
  const handoff = handoffOf(location.state);
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (handoff === null || list === null || handled.current === location.key) return;
    handled.current = location.key;
    (
      document.getElementById(`thread-${handoff}`) ?? document.querySelector<HTMLElement>('main h1')
    )?.focus();
  }, [handoff, list, location.key]);

  const newCount = rows.filter((row) => row.newToPerson).length;

  const rowsList = (
    <RowsCard label={PERSON_THREAD.listLabel}>
      {rows.map((row) =>
        wide ? (
          <PickRow
            key={row.id}
            id={`thread-${row.id}`}
            selected={row.id === selectedId}
            controls={READER_ID}
            onPick={() => pick(row)}
          >
            <ThreadRowBody row={row} />
          </PickRow>
        ) : (
          <li key={row.id}>
            <Link id={`thread-${row.id}`} to={`/messages/${row.id}`} className={rowClassName()}>
              <ThreadRowBody row={row} />
            </Link>
          </li>
        ),
      )}
    </RowsCard>
  );

  const readerPanel = (
    <SidePanel id={READER_ID} labelledBy={READER_HEADING_ID} sticky={false}>
      {reader.view.status === 'ready' ? (
        <PersonReader
          key={reader.view.thread.id}
          thread={reader.view.thread}
          level={2}
          headingId={READER_HEADING_ID}
          onReplied={reader.replied}
        />
      ) : (
        <>
          <h2 id={READER_HEADING_ID} className="sr-only">
            {PERSON_THREAD.title}
          </h2>
          {reader.view.status === 'loading' && <LoadingState onRefresh={reader.retry} />}
          {reader.view.status === 'notFound' && (
            <Alert tone="error">{PERSON_THREAD.notFound}</Alert>
          )}
          {reader.view.status === 'error' && (
            <>
              <Alert tone="error">{describeError(reader.view.error)}</Alert>
              <TextButton onClick={reader.retry}>נסו שוב</TextButton>
            </>
          )}
        </>
      )}
    </SidePanel>
  );

  return (
    <PageShell title={PERSON_THREAD.title}>
      <div className="flex w-full flex-col gap-5.5 pb-8">
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3.5">
          {/* Focusable for `RouteFocus`, which lands here after a client-side route change. */}
          <h1 tabIndex={-1} className="font-display text-display outline-none">
            {PERSON_THREAD.title}
          </h1>
          {rows.length > 0 && (
            <Link to="/contact" className={buttonClassName('outline')}>
              {PERSON_THREAD.newThread}
            </Link>
          )}
        </div>

        {list === null && <LoadingState onRefresh={retry} />}
        {list?.status === 'error' && <PageLoadError error={list.error} onRetry={retry} />}
        {list?.status === 'ready' && rows.length === 0 && <EmptyThreads />}

        {rows.length > 0 && (
          <>
            {/* Plain text, not a live region: the number is read when the page loads and a change in it is never announced. */}
            <p className="text-small text-muted">
              {threadsCount(rows.length)}
              {newCount > 0 ? ` · ${String(newCount)} עם תשובה חדשה` : ''}
              {nextCursor === null ? '' : ' · יש עוד'}
            </p>
            <div {...keepFocus}>
              <SplitView wide={wide} layout="reader" list={rowsList} panel={readerPanel} />
            </div>
            {more.error !== null && <Alert tone="error">{describeError(more.error)}</Alert>}
            {nextCursor !== null && (
              <div className="flex justify-center">
                <Button variant="outline" loading={more.busy} onClick={() => void loadMore()}>
                  {PERSON_THREAD.more}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </PageShell>
  );
};
