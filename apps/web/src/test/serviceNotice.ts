import { screen } from '@testing-library/react';
import { expect } from 'vitest';

/** The queries a page can answer from: the whole screen, or one region of it (`within(main)`). */
type NoticeQueries = Pick<typeof screen, 'getByText' | 'queryByText'>;

/** A word the notice's text has always carried: the page must show none of it while the switch is off. */
const NOTICE_TRACE = /עדיין בבנייה/;

/**
 * The service notice follows its one switch (`src/notice.ts`): while the switch holds a text, the page shows exactly that text;
 * while it is off, the page shows no trace of it. A page test calls this instead of asking for the text, so it stays true
 * whichever way the switch is set.
 */
export const expectServiceNotice = (notice: string | null, queries: NoticeQueries = screen) => {
  if (notice === null) {
    expect(queries.queryByText(NOTICE_TRACE)).not.toBeInTheDocument();
    return;
  }
  expect(queries.getByText(notice)).toBeVisible();
};
