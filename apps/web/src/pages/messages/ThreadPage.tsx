import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { PERSON_THREAD } from '../../conversation/content.js';
import { ArrowLeftIcon } from '../../dna/icons/icons.js';
import { PageShell } from '../../dna/shell/PageShell.js';
import { LoadingState } from '../../dna/system/LoadingState.js';
import { COLUMN_OPENS_FOR_LOAD_ERROR } from '../../dna/system/loadErrorLayout.js';
import { PageLoadError } from '../../dna/system/PageLoadError.js';
import { textActionClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import { handoffTo } from '../../lib/focusHandoff.js';
import { PersonReader } from './PersonReader.js';
import { usePersonThread } from './usePersonThread.js';

const HEADING_ID = 'thread-heading';

/**
 * One conversation on a page of its own - what a phone opens from the list, and what a link to it opens at any width
 * (docs/design/support-thread.md, layout 1). The way back is "לכל הפניות", which hands the focus to the row of this conversation. While
 * the conversation loads the page's title is "הפניות שלי"; once it is there its own heading is the `h1` and takes the focus. Another
 * person's conversation and one that does not exist are the same page: nothing says which.
 */
export const ThreadPage = () => {
  const { id = '' } = useParams();
  const { view, replied, retry } = usePersonThread(id);

  // The conversation replaces the loading state: the focus goes to its heading, which is what the page is now called.
  const ready = view.status === 'ready';
  useEffect(() => {
    if (ready) document.getElementById(HEADING_ID)?.focus();
  }, [ready, id]);

  const title = (
    <h1 tabIndex={-1} className="font-display text-display outline-none">
      {PERSON_THREAD.title}
    </h1>
  );

  return (
    <PageShell title={PERSON_THREAD.title}>
      <div className={`flex w-full max-w-3xl flex-col gap-5.5 pb-8 ${COLUMN_OPENS_FOR_LOAD_ERROR}`}>
        <Link
          to="/messages"
          state={handoffTo(id)}
          className={textActionClassName('link', 'gap-1.5 self-start -ms-2.5')}
        >
          <ArrowLeftIcon />
          {PERSON_THREAD.back}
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
            <Alert tone="error">{PERSON_THREAD.notFound}</Alert>
          </>
        )}
        {view.status === 'error' && (
          <>
            {title}
            <PageLoadError error={view.error} onRetry={retry} />
          </>
        )}
        {view.status === 'ready' && (
          <Card as="section" aria-labelledby={HEADING_ID}>
            <PersonReader
              key={view.thread.id}
              thread={view.thread}
              level={1}
              headingId={HEADING_ID}
              onReplied={replied}
            />
          </Card>
        )}
      </div>
    </PageShell>
  );
};
