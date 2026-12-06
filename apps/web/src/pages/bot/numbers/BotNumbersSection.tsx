import { useRef } from 'react';
import { Link } from 'react-router';
import { LoadErrorCard } from '../../../dna/system/LoadErrorCard.js';
import { LoadingState } from '../../../dna/system/LoadingState.js';
import { inlineLinkClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { Flag } from '../../../dna/ui/feedback/Flag.js';
import {
  NETWORK_WORDS,
  NUMBERS_HEADING,
  NUMBERS_NEED_DOCUMENTS,
  NUMBERS_NEED_DOCUMENTS_LINK,
} from '../../../lib/bot-numbers/numbersWords.js';
import { BotNumberCards } from '../../../trading/numbers/BotNumberCards.js';
import { NumbersNotes } from '../../../trading/numbers/NumbersNotes.js';
import { SECTION_HEADING } from '../../../dna/ui/headingStyles.js';
import { useBotNumbers } from './useBotNumbers.js';

export interface BotNumbersSectionProps {
  readonly connectionId: string;
  /** The bot is running: a bot that is not is not read, and its balance says so. */
  readonly running: boolean;
}

/**
 * The numbers of one bot on its page (docs/design/data-pages.md, "The bot page"): the four cards and what qualifies them. It is ONE section
 * with its heading in every state - loading, closed until the documents are accepted, failed, ready - so the place a retry moves the focus to
 * is always there (the button that was pressed leaves with the error: iron rule A3). It asks for its own data, so numbers that cannot be read
 * never hide a decision that waits on the same page, and nothing here is a number until the API has sent it (H1).
 */
export const BotNumbersSection = ({ connectionId, running }: BotNumbersSectionProps) => {
  const { load, retry } = useBotNumbers(connectionId);
  const heading = useRef<HTMLHeadingElement>(null);

  return (
    <section aria-labelledby="bot-numbers" className="flex flex-col gap-4">
      <h2
        id="bot-numbers"
        ref={heading}
        tabIndex={-1}
        className={`${SECTION_HEADING} outline-none`}
      >
        {NUMBERS_HEADING}
      </h2>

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
            {NUMBERS_NEED_DOCUMENTS}{' '}
            <Link to="/legal/accept" className={inlineLinkClassName}>
              {NUMBERS_NEED_DOCUMENTS_LINK}
            </Link>
          </p>
        </Alert>
      )}

      {load.status === 'ready' && (
        <>
          <div>
            <Flag kind={load.numbers.network === 'mainnet' ? 'notice' : 'quiet'}>
              {NETWORK_WORDS[load.numbers.network]}
            </Flag>
          </div>
          <BotNumberCards numbers={load.numbers} running={running} />
          <NumbersNotes numbers={load.numbers} />
        </>
      )}
    </section>
  );
};
