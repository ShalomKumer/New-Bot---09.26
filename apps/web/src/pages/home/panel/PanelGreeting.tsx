import { Num } from '../../../dna/ui/Num.js';
import { greeting, HOME_EMPTY_LINE, PANEL_SUMMARY } from '../../../home/panelContent.js';
import type { PanelCounts } from './panelCounts.js';
import { StartLink } from './StartLink.js';

/**
 * The top of the home: the greeting, which is the page's one heading, with a line under it - "N of M bots are running", or, for a person with no
 * real bots yet, the first step - and, for that person, the orange button to the strategies at the end of the row (a column on a phone). Nothing
 * that comes from the bots shows until they were loaded (`counts` is `null` before and after a failure): never "0 of 0", and no button over a
 * card that says the bots could not be loaded - the retry is the orange one there.
 */
export const PanelGreeting = ({
  displayName,
  counts,
  documentsPending,
}: {
  readonly displayName: string;
  /** The counts of the person's real bots, once loaded. */
  readonly counts: PanelCounts | null;
  readonly documentsPending: boolean;
}) => {
  const noBots = counts !== null && counts.total === 0;
  return (
    <div className="flex flex-col gap-4 min-[720px]:flex-row min-[720px]:items-center min-[720px]:justify-between min-[720px]:gap-6">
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
        {noBots && <p className="text-muted">{HOME_EMPTY_LINE}</p>}
      </div>
      {noBots && !documentsPending && <StartLink variant="primary" />}
    </div>
  );
};
