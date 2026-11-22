import { useEffect } from 'react';
import { Link } from 'react-router';
import { NOT_FOUND_MESSAGE } from '../../../api/messages.js';
import { ArrowLeftIcon } from '../../../dna/icons/icons.js';
import { PageShell } from '../../../dna/shell/PageShell.js';
import { LoadingState } from '../../../dna/system/LoadingState.js';
import { COLUMN_OPENS_FOR_LOAD_ERROR } from '../../../dna/system/loadErrorLayout.js';
import { PageLoadError } from '../../../dna/system/PageLoadError.js';
import { textActionClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { Card } from '../../../dna/ui/surfaces/Card.js';
import { SUPPORT_THREAD } from '../../../conversation/content.js';
import { handoffTo } from '../../../lib/focusHandoff.js';
import { SupportReader } from './SupportReader.js';
import { THREAD_PAGE_HEADING_ID, useAdminThreadPage } from './useAdminThreadPage.js';

const TITLE = 'פניות';

/**
 * One message of the inbox on a page of its own - what a phone opens from the list (docs/design/support-thread.md, round 2, "The phone"),
 * replacing the cards of the approved inbox. The way back is "לכל הפניות", to the open ones or to the handled ones as this message is,
 * and it hands the focus to this message's row. While it loads the page is titled "פניות"; once it is there its own heading is the `h1`
 * and takes the focus. Opening it is a look recorded in the security log before the page is shown.
 */
export const AdminThreadPage = () => {
  const { id, view, busy, error, markHandled, replied, reload, retry } = useAdminThreadPage();

  const ready = view.status === 'ready';
  useEffect(() => {
    if (ready) document.getElementById(THREAD_PAGE_HEADING_ID)?.focus();
  }, [ready, id]);

  const handledOnes = view.status === 'ready' && view.thread.state === 'handled';
  const title = (
    <h1 tabIndex={-1} className="font-display text-display outline-none">
      {TITLE}
    </h1>
  );

  return (
    <PageShell title={TITLE}>
      <div className={`flex w-full max-w-3xl flex-col gap-5.5 pb-8 ${COLUMN_OPENS_FOR_LOAD_ERROR}`}>
        <Link
          to={handledOnes ? '/admin/messages?state=handled' : '/admin/messages'}
          state={handoffTo(id)}
          className={textActionClassName('link', 'gap-1.5 self-start -ms-2.5')}
        >
          <ArrowLeftIcon />
          {SUPPORT_THREAD.back}
        </Link>

        {view.status === 'loading' && (
          <>
            {title}
            <LoadingState onRefresh={retry} />
          </>
        )}
        {view.status === 'notFound' && (
          <>
            {title}
            <Alert tone="error">{NOT_FOUND_MESSAGE}</Alert>
          </>
        )}
        {view.status === 'error' && (
          <>
            {title}
            <PageLoadError error={view.error} onRetry={retry} />
          </>
        )}
        {view.status === 'ready' && (
          <Card as="section" aria-labelledby={THREAD_PAGE_HEADING_ID}>
            <SupportReader
              key={view.thread.id}
              thread={view.thread}
              level={1}
              headingId={THREAD_PAGE_HEADING_ID}
              busy={busy}
              error={error}
              onHandled={(messageId) => void markHandled(messageId)}
              onReplied={replied}
              onReload={reload}
            />
          </Card>
        )}
      </div>
    </PageShell>
  );
};
