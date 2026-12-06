import { useRef } from 'react';
import { LoadErrorCard } from '../../../dna/system/LoadErrorCard.js';
import { LoadingState } from '../../../dna/system/LoadingState.js';
import { HOME_NUMBERS_AS_OF, HOME_NUMBERS_HEADING } from '../../../lib/bot-numbers/numbersWords.js';
import { SECTION_HEADING } from '../../../dna/ui/headingStyles.js';
import { NetworkNumbers } from '../../../trading/numbers/NetworkNumbers.js';
import { useHomeTotals } from './useHomeTotals.js';

/**
 * The money row of the signed-in home (docs/design/data-pages.md, "The home: the money row"): the totals of the person's bots, one block per
 * network. It is mounted only for a person who has bots and has accepted the documents (a person with none has no row, and one whose documents
 * are pending has no numbers to ask for), and it reads for itself, so a list of bots that is there never waits for it. The section keeps its
 * heading while it loads, fails and shows, so the place a retry moves the focus to is always there (A3). A failure is the quiet card of
 * the error: the page already has its one filled button. Nothing is shown for a person with no network to count.
 */
export const MoneyRow = () => {
  const { load, retry } = useHomeTotals();
  const heading = useRef<HTMLHeadingElement>(null);

  // The answer of an account whose documents are not accepted is already said by the page's own note: no second one here.
  if (load.status === 'needs-documents') return null;
  if (load.status === 'ready' && load.numbers.networks.length === 0) return null;

  return (
    <section aria-labelledby="home-numbers" className="flex flex-col gap-4">
      <h2
        id="home-numbers"
        ref={heading}
        tabIndex={-1}
        className={`${SECTION_HEADING} outline-none`}
      >
        {HOME_NUMBERS_HEADING}
      </h2>

      {load.status === 'loading' && <LoadingState onRefresh={retry} />}

      {load.status === 'failed' && (
        <LoadErrorCard
          error={load.error}
          quiet
          withHomeLink={false}
          onRetry={() => {
            retry();
            heading.current?.focus();
          }}
        />
      )}

      {load.status === 'ready' && (
        <>
          {load.numbers.networks.map((totals) => (
            <NetworkNumbers key={totals.network} totals={totals} />
          ))}
          <p className="text-small text-muted">{HOME_NUMBERS_AS_OF}</p>
        </>
      )}
    </section>
  );
};
