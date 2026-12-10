import type { Ref } from 'react';
import { LoadingState } from '../../../dna/system/LoadingState.js';
import { LoadErrorCard } from '../../../dna/system/LoadErrorCard.js';
import { PANEL_BOTS_HEADING } from '../../../home/panelContent.js';
import { SECTION_HEADING } from '../../../dna/ui/headingStyles.js';
import { BotList } from './BotList.js';
import { EmptyBots } from './EmptyBots.js';
import type { HomeNumbersLoad } from './useHomeNumbers.js';
import type { BotsLoad } from './useControlPanel.js';

export interface BotsSectionProps {
  /** The person's bots on the real exchange (the page filters them), or where their load stands. */
  readonly load: BotsLoad;
  /** The numbers of the bots, asked for apart: the rows never wait for them. */
  readonly numbers: HomeNumbersLoad;
  readonly documentsPending: boolean;
  /** The retry of an error: asks again and puts focus on the heading, because the button that was pressed leaves with the error. */
  readonly onRetry: () => void;
  /** The refresh a long load offers: asks again, and leaves focus where it is, because that button stays. */
  readonly onRefresh: () => void;
  /** The heading, so that the page can put focus on it when a retry is pressed. */
  readonly headingRef: Ref<HTMLHeadingElement>;
}

/**
 * The section of the bots: ONE section with its heading in every state - loading, failed (the card with sad Or, decided 2026-11-22), empty and full - and what each state shows
 * inside it. The heading never leaves the page, so the place a retry moves focus to is still there when the retry succeeds, even with
 * no bots at all (A3: the button that was pressed leaves with the error, and focus must not fall to the top of the document).
 */
export const BotsSection = ({
  load,
  numbers,
  documentsPending,
  onRetry,
  onRefresh,
  headingRef,
}: BotsSectionProps) => (
  <section aria-labelledby="home-bots" className="flex flex-col gap-3">
    <h2 id="home-bots" ref={headingRef} tabIndex={-1} className={`${SECTION_HEADING} outline-none`}>
      {PANEL_BOTS_HEADING}
    </h2>
    {load.status === 'loading' && <LoadingState onRefresh={onRefresh} />}
    {load.status === 'failed' && (
      <LoadErrorCard
        error={load.error}
        onRetry={onRetry}
        // The home page is where "לדף הבית" would lead; and the note of the documents has the page's one orange button.
        withHomeLink={false}
        quiet={documentsPending}
      />
    )}
    {load.status === 'ready' && load.connections.length === 0 && (
      <EmptyBots documentsPending={documentsPending} />
    )}
    {load.status === 'ready' && load.connections.length > 0 && (
      <BotList connections={load.connections} numbers={numbers} />
    )}
  </section>
);
