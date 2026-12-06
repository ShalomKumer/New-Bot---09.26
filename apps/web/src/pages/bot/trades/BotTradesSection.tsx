import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { LoadErrorCard } from '../../../dna/system/LoadErrorCard.js';
import { LoadingState } from '../../../dna/system/LoadingState.js';
import { Button } from '../../../dna/ui/buttons/Button.js';
import { inlineLinkClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { SECTION_HEADING } from '../../../dna/ui/headingStyles.js';
import { NUMBERS_NEED_DOCUMENTS_LINK } from '../../../lib/bot-numbers/numbersWords.js';
import {
  SHOW_MORE_TRADES,
  TRADES_AMOUNTS_NOTE,
  TRADES_EMPTY,
  TRADES_FACTS,
  TRADES_HEADING,
  TRADES_NEED_DOCUMENTS,
  shownTrades,
} from '../../../lib/bot-trades/tradeWords.js';
import { loadErrorView } from '../../../lib/loadError.js';
import { TradeList } from './TradeList.js';
import { tradeRowId } from './TradeRow.js';
import { useBotTrades } from './useBotTrades.js';

export interface BotTradesSectionProps {
  readonly connectionId: string;
}

/**
 * The orders of one bot on its page (docs/design/data-pages.md, "The bot page"): a row for each, newest first, a page at a time. It is ONE
 * section with its heading in every state - loading, closed until the documents are accepted, failed, empty, ready - so the place a retry
 * moves the focus to is always there (the button that was pressed leaves with the error: iron rule A3). It asks for its own data, so a list
 * that cannot be read never hides a decision that waits on the same page, and it says in every state that a row is an order as the exchange
 * reported it and that the closed result is computed apart. Key it by the bot (and by what a decision changes): rows of one never stand under
 * another, and a row that was waiting does not stay as it was after the decision.
 */
export const BotTradesSection = ({ connectionId }: BotTradesSectionProps) => {
  const { load, retry, loadMore, focusDone } = useBotTrades(connectionId);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusRowId = load.status === 'ready' ? load.focusRowId : null;

  // The last page takes the button with it: the focus goes to the first row that page added.
  useEffect(() => {
    if (focusRowId === null) return;
    document.getElementById(tradeRowId(focusRowId))?.focus();
    focusDone();
  }, [focusRowId, focusDone]);

  return (
    <section aria-labelledby="bot-trades" className="flex flex-col gap-4">
      <h2 id="bot-trades" ref={heading} tabIndex={-1} className={`${SECTION_HEADING} outline-none`}>
        {TRADES_HEADING}
      </h2>
      <p className="text-small text-muted">{TRADES_FACTS}</p>

      {load.status === 'loading' && <LoadingState onRefresh={retry} />}

      {load.status === 'failed' && (
        <LoadErrorCard
          error={load.error}
          // The page has its own filled button when a decision waits, so nothing in the card is orange; "to the home page" is not what a retry is for.
          quiet
          withHomeLink={false}
          onRetry={() => {
            retry();
            heading.current?.focus();
          }}
        />
      )}

      {load.status === 'needs-documents' && (
        <Alert tone="info">
          <p>
            {TRADES_NEED_DOCUMENTS}{' '}
            <Link to="/legal/accept" className={inlineLinkClassName}>
              {NUMBERS_NEED_DOCUMENTS_LINK}
            </Link>
          </p>
        </Alert>
      )}

      {load.status === 'ready' && load.rows.length === 0 && (
        <p className="text-muted">{TRADES_EMPTY}</p>
      )}

      {load.status === 'ready' && load.rows.length > 0 && (
        <>
          <p role="status" className="text-small text-muted">
            {shownTrades(load.rows.length)}
          </p>
          <TradeList trades={load.rows} />
          <p className="text-small text-muted">{TRADES_AMOUNTS_NOTE}</p>

          {load.more.status === 'failed' && (
            // The rows already shown stay, and the button below is the retry: nothing moves the focus.
            <Alert tone="error">{loadErrorView(load.more.error).message}</Alert>
          )}
          {load.nextCursor !== null && (
            <div className="flex justify-center">
              <Button variant="outline" loading={load.more.status === 'loading'} onClick={loadMore}>
                {SHOW_MORE_TRADES}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
};
