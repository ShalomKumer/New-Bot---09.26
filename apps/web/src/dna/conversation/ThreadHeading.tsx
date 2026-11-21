import type { ReactNode } from 'react';
import { Moment } from '../ui/Moment.js';
import { Num } from '../ui/Num.js';

export interface ThreadHeadingProps {
  /** 1 on the page of one conversation (a phone), 2 in the reader beside the list. */
  readonly level: 1 | 2;
  readonly id: string;
  /** The topic, in words. */
  readonly title: string;
  /** The state of the conversation, in words and an icon (`ThreadFlag`). */
  readonly flag: ReactNode;
  readonly openedAt: string;
  /** How many messages it holds; left out for a message that is not a conversation (a visitor's), which has only a time. */
  readonly count?: number | undefined;
}

/**
 * What a conversation is called, and the line under it: "נפתחה ... · N הודעות". The heading is focusable, so a page can put the focus on
 * it when it opens, and the way back from a conversation's page can find its own row (docs/design/support-thread.md, "For stage 4").
 */
export const ThreadHeading = ({ level, id, title, flag, openedAt, count }: ThreadHeadingProps) => {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <Heading
          id={id}
          tabIndex={-1}
          className={`${level === 1 ? 'font-display text-display' : 'text-lead font-semibold leading-snug'} outline-none`}
        >
          {title}
        </Heading>
        {flag}
      </div>
      <p className="text-small text-muted">
        נפתחה <Moment iso={openedAt} />
        {count !== undefined && (
          <>
            {' '}
            ·{' '}
            {count === 1 ? (
              'הודעה אחת'
            ) : (
              <>
                <Num>{count}</Num> הודעות
              </>
            )}
          </>
        )}
      </p>
    </>
  );
};
