import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { EXCHANGE_NAMES, exchangeIdSchema, isSupportedExchange } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import type { Connection } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { PageShell } from '../../dna/shell/PageShell.js';
import { LoadingState } from '../../dna/system/LoadingState.js';
import { COLUMN_OPENS_FOR_LOAD_ERROR } from '../../dna/system/loadErrorLayout.js';
import { PageLoadError } from '../../dna/system/PageLoadError.js';
import { Num } from '../../dna/ui/Num.js';
import { inlineLinkClassName, textActionClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import type { AccountFormValues } from '../../trading/AccountKeyForm.js';
import { ExchangeChoice } from '../../trading/ExchangeChoice.js';
import { GuideFlow, type FlowScreen } from '../../trading/GuideFlow.js';
import { NotFoundPage } from '../system/NotFoundPage.js';
import { SwitchConfirm, SwitchDone } from './SwitchConfirm.js';
import { type Checked, parseStep, failureOf } from './switchFlow.js';
import { useSwitchAccountPage } from './useSwitchAccountPage.js';
import { SwitchKeyStep } from './SwitchKeyStep.js';

const TITLE = 'החלפת חשבון מסחר';

/**
 * Moving a bot to another sub-account, on this exchange or another (docs/design/trading.md, round 3): the same timeline, guide and key form
 * as starting a bot, then a last step, "אישור ההחלפה", which says what will change - and only there is anything saved. The key is checked
 * with the exchange first and kept only in this page's memory; the server checks it again and writes the move in one step, so leaving at
 * any point leaves the bot exactly where it was. The key screen has no risk box: the bot was started already.
 */
export const SwitchAccountPage = () => {
  const {
    id,
    client,
    searchParams,
    setSearchParams,
    redirectOnUnverified,
    load,
    setLoad,
    retry,
    checked,
    setChecked,
    submitting,
    setSubmitting,
    failure,
    setFailure,
    moved,
    setMoved,
    proof,
    alive,
  } = useSwitchAccountPage();

  if (id === undefined || load.status === 'not-found') return <NotFoundPage />;

  /** The page's frame - the shell, the title and its heading - round whatever state the load is in. */
  const frame = (children: ReactNode) => (
    <PageShell title={TITLE}>
      <div className={`flex w-full max-w-3xl flex-col gap-6 pb-8 ${COLUMN_OPENS_FOR_LOAD_ERROR}`}>
        {/* Focusable for `RouteFocus`, which lands here after a client-side route change. */}
        <h1 tabIndex={-1} className="font-display text-display outline-none">
          {TITLE}
        </h1>
        {children}
      </div>
    </PageShell>
  );

  if (load.status === 'loading') return frame(<LoadingState onRefresh={retry} />);
  if (load.status === 'error') return frame(<PageLoadError error={load.error} onRetry={retry} />);

  if (moved !== null) {
    return frame(
      <Card as="section" aria-label={TITLE}>
        <SwitchDone account={moved.account} />
      </Card>,
    );
  }

  const { connection, bot } = load;

  // The URL is the flow's place: `?exchange=binance&step=connect`. Anything it names that the strategy or the platform does not offer is
  // ignored, and the person is back at the exchange choice.
  const requested = exchangeIdSchema.safeParse(searchParams.get('exchange'));
  const exchange: ExchangeId | null =
    requested.success &&
    isSupportedExchange(requested.data) &&
    bot.supportedExchanges.includes(requested.data)
      ? requested.data
      : null;
  const step = parseStep(searchParams.get('step'));

  // The confirmation exists only for a key this page checked: after a refresh there is none, and the person is back at the key form.
  const confirming =
    exchange !== null && step === 'confirm' && checked !== null && checked.exchange === exchange;
  const screen: FlowScreen = confirming ? 'confirm' : step === 'confirm' ? 'connect' : (step ?? 1);

  const goTo = (next: FlowScreen) => {
    if (exchange !== null) setSearchParams({ exchange, step: String(next) });
  };

  const leaveExchange = () => {
    // The password and the code were typed for the move that is being left: they do not wait for another.
    proof.clear();
    setChecked(null);
    setFailure(null);
    setSearchParams({});
  };

  const handleChecked = (exchangeOfKey: ExchangeId, values: AccountFormValues) => {
    if (!alive.current) return;
    setChecked({ exchange: exchangeOfKey, values });
    setFailure(null);
    goTo('confirm');
  };

  /**
   * The bot is on another account than the one this page showed. Show what is connected now, so the next confirmation is of what the
   * person can see. And if that is the very account this page was moving the bot to - an earlier try whose answer got lost, or another
   * tab - the move is done, not failed.
   */
  const showWhatIsConnected = async (sent: Checked) => {
    let fresh: Connection;
    try {
      fresh = await client.getConnection(connection.id);
    } catch (error) {
      // Not able to look: if the bot is gone there is nothing left to move, and if the email is not verified the person is sent to do
      // that; anything else leaves the failure on screen.
      if (redirectOnUnverified(error)) return;
      if (error instanceof ApiError && error.status === 404) setLoad({ status: 'not-found' });
      return;
    }
    const isTheMove =
      fresh.account.exchange === sent.exchange &&
      fresh.account.label === sent.values.label &&
      fresh.account.subAccountRef === sent.values.subAccountRef;
    if (isTheMove) {
      setFailure(null);
      setChecked(null);
      setMoved(fresh);
      return;
    }
    setLoad({ status: 'ready', connection: fresh, bot: fresh.bot ?? bot });
  };

  const handleConfirm = async () => {
    if (checked === null) return;
    // A bot of the real exchange is moved only with the password and a code, typed on this step and sent in this request.
    const real = connection.account.network === 'mainnet';
    const proofGiven = real ? proof.check() : undefined;
    if (real && proofGiven === undefined) return;
    setSubmitting(true);
    setFailure(null);
    try {
      const updated = await client.switchConnectionAccount(connection.id, {
        exchange: checked.exchange,
        ...checked.values,
        // Which account the person was shown: the move is refused if the bot is elsewhere by now.
        expectedAccount: connection.account.token,
        ...proofGiven,
      });
      // Moved. The secret is no longer needed on this page: drop it, and the password and the code with it.
      proof.clear();
      setChecked(null);
      setMoved(updated);
    } catch (error) {
      // A password does not stay for another try, and a code is good once: both go, whatever the answer was.
      proof.clear();
      if (redirectOnUnverified(error)) return;
      // The refusal of the password or of the code is said under its own field, not as the failure of the move.
      if (real && proof.showFailure(error)) return;
      setFailure(failureOf(error));
      if (error instanceof ApiError && error.code === 'ACCOUNT_CHANGED_CONCURRENTLY') {
        await showWhatIsConnected(checked);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return frame(
    <>
      <div className="flex flex-col gap-1 text-muted">
        <p>
          בוט: {/* A strategy that was switched off has no page to go to. */}
          {bot.status === 'active' ? (
            <Link to={`/strategies/${bot.id}`} className={inlineLinkClassName}>
              {bot.name}
            </Link>
          ) : (
            <span className="font-semibold text-ink">{bot.name}</span>
          )}{' '}
          · <Num>{bot.symbol}</Num> · <Num>{bot.timeframe}</Num>
        </p>
        <p>
          מחובר כרגע ל-{EXCHANGE_NAMES[connection.account.exchange]} · {connection.account.label}
        </p>
      </div>

      <Card as="section" aria-label={TITLE}>
        {!confirming && (
          <Alert tone="info" silent>
            שום דבר לא נשמר עד שתאשרו בסוף. אם תעזבו באמצע, הבוט ימשיך כמו שהוא על החשבון הנוכחי.{' '}
            <Link to="/bots" className={textActionClassName('link', 'underline')}>
              ביטול וחזרה לבוטים
            </Link>
          </Alert>
        )}

        {exchange === null ? (
          <ExchangeChoice
            supportedExchanges={bot.supportedExchanges}
            onPick={(picked) => setSearchParams({ exchange: picked })}
          />
        ) : (
          <GuideFlow
            key={exchange}
            exchange={exchange}
            screen={screen}
            onScreen={goTo}
            onLeave={leaveExchange}
            keyStep={(props) => (
              <SwitchKeyStep
                {...props}
                connectionId={connection.id}
                exchange={exchange}
                network={connection.account.network}
                initial={checked?.exchange === exchange ? checked.values : undefined}
                onChecked={(values) => handleChecked(exchange, values)}
              />
            )}
            confirmStep={{
              ready: checked !== null && checked.exchange === exchange,
              busy: submitting,
              render: () =>
                checked === null ? null : (
                  <SwitchConfirm
                    from={connection.account}
                    to={{ exchange: checked.exchange, label: checked.values.label }}
                    submitting={submitting}
                    failure={failure}
                    {...(connection.account.network === 'mainnet' ? { proof } : {})}
                    onConfirm={() => void handleConfirm()}
                    onBack={() => {
                      // Back to the key: what was typed for the confirmation is not kept, a password least of all.
                      proof.clear();
                      setFailure(null);
                      goTo('connect');
                    }}
                  />
                ),
            }}
          />
        )}
      </Card>
    </>,
  );
};
