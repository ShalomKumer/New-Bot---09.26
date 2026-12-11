import { useRef } from 'react';
import { PageShell } from '../../../dna/shell/PageShell.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { Num } from '../../../dna/ui/Num.js';
import { HOME_NOTICE } from '../../../home/content.js';
import { greeting, PANEL_SUMMARY } from '../../../home/panelContent.js';
import { SITE_NAME } from '../../../lib/site.js';
import { BotsSection } from './BotsSection.js';
import { HomeMoneySection } from './HomeMoneySection.js';
import { realBotsOf } from './homeMoney.js';
import { PANEL_COLUMN } from './panelLayout.js';
import { countBots } from './panelCounts.js';
import { PanelNotes } from './PanelNotes.js';
import { useControlPanel, type BotsLoad } from './useControlPanel.js';
import { useHomeNumbers } from './useHomeNumbers.js';

export interface ControlPanelProps {
  readonly displayName: string;
  /** Documents waiting to be accepted: they close the strategies and leave the bots open (the same two doors as the gate). */
  readonly documentsPending: boolean;
}

/**
 * The home page of a signed-in person with a verified address: a control panel built only from the data that exists today
 * (docs/design/home.md, "The signed-in home and the foot of 2026-12-10"). Top to bottom: the site's notice; the greeting (the page's one
 * heading) with "N of M bots are running" under it; the notes (about every bot); the money of the bots on the REAL exchange - the cards of the
 * sums, the balance by bot and the state of the bots - for a person who has such bots (and, for the sums, has accepted the documents); the
 * section of the bots, a table or cards. Only real money is counted, listed and summed. The tab says the site's name, not the greeting. What
 * comes from the bots - the line under the greeting, the notes, the state - waits for them, and is not shown when they could not be loaded:
 * never "0 of 0".
 */
export const ControlPanel = ({ displayName, documentsPending }: ControlPanelProps) => {
  const { load, retry } = useControlPanel();
  const botsHeading = useRef<HTMLHeadingElement>(null);
  const connections = load.status === 'ready' ? load.connections : null;
  // The money of this page is real money only: a bot on the play market is not counted, listed or summed here, but a note about ANY bot still shows.
  const realBots = connections === null ? null : realBotsOf(connections);
  const counts = realBots === null ? null : countBots(realBots);
  const hasRealBots = realBots !== null && realBots.length > 0;
  const { load: numbers, retry: retryNumbers } = useHomeNumbers(hasRealBots && !documentsPending);
  const botsLoad: BotsLoad =
    load.status === 'ready' ? { status: 'ready', connections: realBots ?? [] } : load;

  /** The button that was pressed leaves with the error: focus goes to the heading of the section, which stays (rule 8 of docs/design/system-pages.md). */
  const retryAndKeepFocus = () => {
    retry();
    botsHeading.current?.focus();
  };

  return (
    <PageShell title={greeting(displayName)} documentTitle={SITE_NAME}>
      <div className={PANEL_COLUMN}>
        {HOME_NOTICE !== null && <Alert tone="info">{HOME_NOTICE}</Alert>}
        <div className="flex flex-col gap-1.5">
          {/* Focusable for `RouteFocus`, which lands here after a client-side route change. */}
          <h1 tabIndex={-1} className="font-display text-display outline-none">
            {greeting(displayName)}
          </h1>
          {counts !== null && counts.total > 0 && (
            <p className="text-muted">
              <Num>{counts.running}</Num> {PANEL_SUMMARY.of} <Num>{counts.total}</Num>{' '}
              {PANEL_SUMMARY.rest}
            </p>
          )}
        </div>
        <PanelNotes documentsPending={documentsPending} connections={connections} />
        {counts !== null && hasRealBots && (
          <HomeMoneySection
            numbers={numbers}
            bots={realBots ?? []}
            counts={counts}
            onRetry={retryNumbers}
          />
        )}
        <BotsSection
          load={botsLoad}
          numbers={numbers}
          documentsPending={documentsPending}
          onRetry={retryAndKeepFocus}
          onRefresh={retry}
          headingRef={botsHeading}
        />
      </div>
    </PageShell>
  );
};
