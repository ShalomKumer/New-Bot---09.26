import type { Ref } from 'react';
import { LoadingState } from '../../../dna/system/LoadingState.js';
import { SectionLoadError } from '../../../dna/system/SectionLoadError.js';
import { PANEL_BOTS_HEADING } from '../../../home/panelContent.js';
import { BotList } from './BotList.js';
import { EmptyBots } from './EmptyBots.js';
import type { BotsLoad } from './useControlPanel.js';

export interface BotsSectionProps {
  readonly load: BotsLoad;
  readonly documentsPending: boolean;
  /** Asks for the bots again (the retry, and the refresh a long load offers). */
  readonly onRetry: () => void;
  /** The heading, so that the page can put focus on it when a retry is pressed. */
  readonly headingRef: Ref<HTMLHeadingElement>;
}

/**
 * The section of the bots: ONE section with its heading in every state - loading, failed, empty and full - and what each state shows
 * inside it. The heading never leaves the page, so the place a retry moves focus to is still there when the retry succeeds, even with
 * no bots at all (A3: the button that was pressed leaves with the error, and focus must not fall to the top of the document).
 */
export const BotsSection = ({ load, documentsPending, onRetry, headingRef }: BotsSectionProps) => (
  <section aria-labelledby="home-bots" className="flex flex-col gap-3">
    <h2
      id="home-bots"
      ref={headingRef}
      tabIndex={-1}
      className="text-section font-semibold outline-none"
    >
      {PANEL_BOTS_HEADING}
    </h2>
    {load.status === 'loading' && <LoadingState onRefresh={onRetry} />}
    {load.status === 'failed' && <SectionLoadError error={load.error} onRetry={onRetry} />}
    {load.status === 'ready' && load.connections.length === 0 && (
      <EmptyBots documentsPending={documentsPending} />
    )}
    {load.status === 'ready' && load.connections.length > 0 && (
      <BotList connections={load.connections} />
    )}
  </section>
);
