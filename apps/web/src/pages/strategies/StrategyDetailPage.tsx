import { Link } from 'react-router';
import { ArrowLeftIcon } from '../../dna/icons/icons.js';
import { PageShell } from '../../dna/shell/PageShell.js';
import { LoadingState } from '../../dna/system/LoadingState.js';
import { COLUMN_OPENS_FOR_LOAD_ERROR } from '../../dna/system/loadErrorLayout.js';
import { PageLoadError } from '../../dna/system/PageLoadError.js';
import { PairChips } from '../../dna/trading/PairChips.js';
import { buttonClassName, textActionClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { START_TRADING, STRATEGIES_TITLE, STRATEGY_FACTS_LABEL } from '../../trading/content.js';
import { RiskNote } from '../../trading/RiskNote.js';
import { TwoFactorNote } from '../../trading/TwoFactorNote.js';
import { NotFoundPage } from '../system/NotFoundPage.js';
import { StrategyAdminPanel } from './StrategyAdminPanel.js';
import { StrategyStatusFlag } from './StrategyStatusFlag.js';
import { BOT_STATUS_NOTES } from './statusDisplay.js';
import { WhatHappens } from './WhatHappens.js';
import { isAdminBot, useStrategyPage } from './useStrategyPage.js';

const GENERIC_TITLE = 'אסטרטגיה';

/**
 * One strategy (docs/design/trading.md, round 1): its name, what it trades, for an operator its state, the description, what happens
 * when the button is pressed, the risk, and the one orange button "להתחיל לסחור" - which is only on an active strategy. For an
 * operator with two-factor, the management panel closes the page. The heading is one element in every state, so the focus a route
 * change gives it is not lost when the strategy arrives.
 */
export const StrategyDetailPage = () => {
  const { id, load, retry, replace, isAdmin, needsTwoFactor } = useStrategyPage();

  if (id === undefined || load.status === 'not-found') return <NotFoundPage />;

  const strategy = load.status === 'ready' ? load.strategy : null;
  const title = strategy?.name ?? GENERIC_TITLE;

  return (
    <PageShell title={title}>
      <div className={`flex w-full max-w-3xl flex-col gap-6 pb-8 ${COLUMN_OPENS_FOR_LOAD_ERROR}`}>
        <Link to="/strategies" className={textActionClassName('link', '-ms-2.5 self-start')}>
          <ArrowLeftIcon className="me-1.5" />
          {STRATEGIES_TITLE}
        </Link>
        {/* Focusable for `RouteFocus`, which lands here after a client-side route change. */}
        <h1 tabIndex={-1} className="font-display text-display outline-none">
          {title}
        </h1>

        {load.status === 'loading' && <LoadingState onRefresh={retry} />}
        {load.status === 'error' && <PageLoadError error={load.error} onRetry={retry} />}

        {strategy !== null && (
          <>
            <PairChips
              symbol={strategy.symbol}
              timeframe={strategy.timeframe}
              exchanges={strategy.supportedExchanges}
              label={STRATEGY_FACTS_LABEL}
            />
            {isAdmin && (
              <div className="flex flex-wrap items-center gap-3">
                <StrategyStatusFlag status={strategy.status} />
                <p className="text-small text-muted">{BOT_STATUS_NOTES[strategy.status]}</p>
              </div>
            )}
            {strategy.description !== undefined && (
              <p className="whitespace-pre-line text-body">{strategy.description}</p>
            )}

            {strategy.status === 'active' && (
              <>
                <WhatHappens />
                <RiskNote withAllIn />
                <Link
                  to={`/strategies/${strategy.id}/start`}
                  className={buttonClassName('primary', 'w-full sm:w-auto sm:self-start sm:px-12')}
                >
                  {START_TRADING}
                </Link>
              </>
            )}

            {needsTwoFactor && <TwoFactorNote />}

            {isAdmin && isAdminBot(strategy) && (
              <StrategyAdminPanel
                // Keyed by strategy: unsaved edits must never be carried over and saved onto another one.
                key={strategy.id}
                bot={strategy}
                onBotChange={replace}
              />
            )}
          </>
        )}
      </div>
    </PageShell>
  );
};
