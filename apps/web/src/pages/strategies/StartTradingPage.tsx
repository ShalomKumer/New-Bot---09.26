import { Link } from 'react-router';
import { PageShell } from '../../dna/shell/PageShell.js';
import { LoadingState } from '../../dna/system/LoadingState.js';
import { COLUMN_OPENS_FOR_LOAD_ERROR } from '../../dna/system/loadErrorLayout.js';
import { PageLoadError } from '../../dna/system/PageLoadError.js';
import { Num } from '../../dna/ui/Num.js';
import { inlineLinkClassName, textActionClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import { ALREADY_RUNNING } from '../../trading/content.js';
import { ExchangeChoice } from '../../trading/ExchangeChoice.js';
import { ModeChoice } from '../../trading/ModeChoice.js';
import { GuideFlow } from '../../trading/GuideFlow.js';
import { NotFoundPage } from '../system/NotFoundPage.js';
import { StartKeyStep } from './StartKeyStep.js';
import { useStartTradingPage } from './useStartTradingPage.js';

const TITLE = 'התחלת מסחר';

/**
 * The path that starts a bot on a strategy (docs/design/trading.md, round 2): the exchange, how the bot will trade (nothing preselected),
 * its guide, the sub-account with its key and, in the same request, the risk disclosure. A timeline of dots leads it; no character on it (money and risk). A strategy that is not
 * active, or that the person already runs, gets a sentence and no flow. The heading is one element in every state.
 */
export const StartTradingPage = () => {
  const {
    id,
    load,
    retry,
    exchange,
    step,
    mode,
    setMode,
    network,
    networkOffered,
    setNetwork,
    decided,
    pickExchange,
    chooseExchange,
    goToStep,
  } = useStartTradingPage();

  if (id === undefined || load.status === 'not-found') return <NotFoundPage />;

  const ready = load.status === 'ready' ? load : null;
  // A person runs a strategy once: do not offer the flow at all when they already have a bot on it.
  const alreadyRunning =
    ready !== null && ready.connections.some((connection) => connection.botId === ready.bot.id);

  return (
    <PageShell title={TITLE}>
      <div className={`flex w-full max-w-3xl flex-col gap-6 pb-8 ${COLUMN_OPENS_FOR_LOAD_ERROR}`}>
        {/* Focusable for `RouteFocus`, which lands here after a client-side route change. */}
        <h1 tabIndex={-1} className="font-display text-display outline-none">
          {TITLE}
        </h1>

        {load.status === 'loading' && <LoadingState onRefresh={retry} />}
        {load.status === 'error' && <PageLoadError error={load.error} onRetry={retry} />}

        {ready !== null && (
          <>
            <p className="text-muted">
              אסטרטגיה:{' '}
              <Link to={`/strategies/${ready.bot.id}`} className={inlineLinkClassName}>
                {ready.bot.name}
              </Link>{' '}
              · <Num>{ready.bot.symbol}</Num> · <Num>{ready.bot.timeframe}</Num>
            </p>

            <Card as="section" aria-label={TITLE}>
              {ready.bot.status !== 'active' ? (
                <Alert tone="info">האסטרטגיה אינה פעילה כרגע, ולכן אי אפשר להתחיל לסחור בה.</Alert>
              ) : alreadyRunning ? (
                <Alert tone="info">
                  {ALREADY_RUNNING}{' '}
                  <Link to="/bots" className={textActionClassName('link', 'underline')}>
                    לבוטים שלי
                  </Link>
                </Alert>
              ) : exchange === null ? (
                <ExchangeChoice
                  supportedExchanges={ready.bot.supportedExchanges}
                  onPick={pickExchange}
                />
              ) : (
                <GuideFlow
                  key={exchange}
                  exchange={exchange}
                  screen={step}
                  onScreen={goToStep}
                  onLeave={chooseExchange}
                  modeStep={{
                    chosen: decided,
                    render: ({ next, back }) => (
                      <ModeChoice
                        value={mode}
                        onChoose={setMode}
                        networkOffered={networkOffered}
                        network={network}
                        onChooseNetwork={setNetwork}
                        onNext={next}
                        onBack={back}
                      />
                    ),
                  }}
                  keyStep={(props) =>
                    // The flow shows the key's screen only once the mode - and, where the real market is open, the money - is chosen;
                    // without them there is nothing to start a bot with.
                    mode === null || network === null ? null : (
                      <StartKeyStep
                        bot={ready.bot}
                        exchange={exchange}
                        mode={mode}
                        network={network}
                        {...props}
                      />
                    )
                  }
                />
              )}
            </Card>
          </>
        )}
      </div>
    </PageShell>
  );
};
