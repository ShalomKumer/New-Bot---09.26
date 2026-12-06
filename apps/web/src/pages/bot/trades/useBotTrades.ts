import { useCallback } from 'react';
import type { BotTradeRow } from '@app/shared';
import { useBotTradesClient } from '../../../contexts/BotTradesClientContext.js';
import { useCursorPages, type CursorPage, type PagesLoad } from '../../../hooks/useCursorPages.js';
import { failureOf } from '../../../lib/bot-numbers/numbersLoad.js';

/** Where the list of one bot's trades is: the paging of `useCursorPages`, or closed because the documents in force are not accepted. */
export type BotTradesLoad = PagesLoad<BotTradeRow, null> | { readonly status: 'needs-documents' };

/**
 * The trades of one bot, a page at a time: the paging of `useCursorPages` (stale answers dropped, a press while a page is on its way swallowed,
 * the focus owed to the first row of the page that ends the list), asked for apart from the rest of the page so that a list that cannot be read
 * never hides a decision that waits on it. The one failure with words of its own - the documents in force are not accepted - is its own state.
 * A list has no counters, so its head is nothing.
 */
export const useBotTrades = (connectionId: string) => {
  const client = useBotTradesClient();

  /** Reads one page: the first without a cursor, a later one with the cursor of the page before. */
  const read = useCallback(
    async (cursor?: string): Promise<CursorPage<BotTradeRow, null>> => {
      const page = await client.forBot(connectionId, cursor);
      return { rows: page.trades, nextCursor: page.nextCursor, head: null };
    },
    [client, connectionId],
  );

  const { load: pages, retry, loadMore, focusDone } = useCursorPages(read);

  let load: BotTradesLoad = pages;
  if (pages.status === 'failed') {
    const outcome = failureOf(pages.error);
    if (outcome.status === 'needs-documents') load = outcome;
  }

  return { load, retry, loadMore, focusDone };
};
