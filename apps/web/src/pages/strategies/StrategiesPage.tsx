import { useRef } from 'react';
import { Link } from 'react-router';
import { OrPeek } from '../../dna/character/OrPeek.js';
import { OR_ROOM } from '../../dna/character/orRoom.js';
import { PlusIcon } from '../../dna/icons/icons.js';
import { PageShell } from '../../dna/shell/PageShell.js';
import { LoadingState } from '../../dna/system/LoadingState.js';
import { PageLoadError } from '../../dna/system/PageLoadError.js';
import { buttonClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import {
  NEW_STRATEGY,
  STRATEGIES_ADMIN_NOTE,
  STRATEGIES_NONE,
  STRATEGIES_NONE_ADMIN,
  STRATEGIES_TITLE,
} from '../../trading/content.js';
import { RiskNote } from '../../trading/RiskNote.js';
import { TwoFactorNote } from '../../trading/TwoFactorNote.js';
import { StrategyRow } from './StrategyRow.js';
import { useStrategiesPage } from './useStrategiesPage.js';

/** Nobody has made a strategy that this person can see: Or peeks over a plain card for a user, an operator sees a dashed note (no character in the operator's area). */
const NoStrategies = ({ isAdmin }: { readonly isAdmin: boolean }) => {
  const card = useRef<HTMLDivElement>(null);
  if (isAdmin) {
    return (
      <div
        role="note"
        className="rounded-card border border-dashed border-line-strong p-6 text-center text-muted"
      >
        {STRATEGIES_NONE_ADMIN}
      </div>
    );
  }
  return (
    <div className={`mx-auto w-full max-w-[560px] ${OR_ROOM}`}>
      <Card as="section" ref={card} aria-label={STRATEGIES_TITLE} className="relative">
        <OrPeek scope={card} />
        <p className="text-lead">{STRATEGIES_NONE}</p>
      </Card>
    </div>
  );
};

/**
 * The strategies (docs/design/trading.md, round 1): the title, for an operator the note and the one orange button "אסטרטגיה חדשה", the
 * risk box above the list, and the list as the rows of one card. Each row has its own outline button; no row is orange.
 */
export const StrategiesPage = () => {
  const { strategies, failure, retry, isAdmin, needsTwoFactor } = useStrategiesPage();

  return (
    <PageShell title={STRATEGIES_TITLE}>
      <div className="flex w-full max-w-5xl flex-col gap-6 pb-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Focusable for `RouteFocus`, which lands here after a client-side route change. */}
          <h1 tabIndex={-1} className="font-display text-display outline-none">
            {STRATEGIES_TITLE}
          </h1>
          {isAdmin && (
            <Link to="/strategies/new" className={buttonClassName('primary')}>
              <PlusIcon />
              {NEW_STRATEGY}
            </Link>
          )}
        </div>
        {isAdmin && <p className="text-muted">{STRATEGIES_ADMIN_NOTE}</p>}
        {needsTwoFactor && <TwoFactorNote />}

        {failure !== null ? (
          <PageLoadError error={failure.error} onRetry={retry} quiet={isAdmin} />
        ) : strategies === null ? (
          <LoadingState onRefresh={retry} />
        ) : strategies.length === 0 ? (
          <NoStrategies isAdmin={isAdmin} />
        ) : (
          <>
            <RiskNote />
            <ul
              role="list"
              aria-label={STRATEGIES_TITLE}
              className="overflow-hidden rounded-card border border-line bg-surface shadow-(--sh-card)"
            >
              {strategies.map((strategy) => (
                <StrategyRow key={strategy.id} strategy={strategy} showStatus={isAdmin} />
              ))}
            </ul>
          </>
        )}
      </div>
    </PageShell>
  );
};
