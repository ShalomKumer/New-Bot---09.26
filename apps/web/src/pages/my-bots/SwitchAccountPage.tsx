import { Link } from 'react-router';
import { EXCHANGE_NAMES, exchangeIdSchema, isSupportedExchange } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import type { Connection } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { Alert } from '../../components/ui/Alert.js';
import { Layout } from '../../components/layout/Layout.js';
import { LoadingState } from '../../components/ui/LoadingState.js';
import { NotFoundPage } from '../system/NotFoundPage.js';
import type { AccountFormValues } from '../../components/exchange-account/AccountForm.js';
import { ExchangePicker } from '../../components/exchange-account/ExchangePicker.js';
import { GuideWizard, type WizardStep } from '../../components/exchange-account/GuideWizard.js';
import { SwitchConfirm, SwitchDone } from './SwitchConfirm.js';
import { type Checked, type Screen, parseStep, failureOf } from './switchFlow.js';
import { useSwitchAccountPage } from './useSwitchAccountPage.js';
import { SwitchKeyStep } from './SwitchKeyStep.js';

const TITLE = 'החלפת חשבון מסחר';

/**
 * Moving a bot to another sub-account, on this exchange or another: the same guide and key form as
 * starting a bot, then a confirmation. The key is checked with the exchange first and kept only in
 * this page's memory; the server checks it again and writes the move in one step, so leaving at any
 * point leaves the bot exactly where it was.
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
    checked,
    setChecked,
    submitting,
    setSubmitting,
    failure,
    setFailure,
    moved,
    setMoved,
    alive,
  } = useSwitchAccountPage();

  if (id === undefined || load.status === 'not-found') return <NotFoundPage />;
  if (load.status === 'loading') {
    return (
      <Layout title={TITLE}>
        <LoadingState />
      </Layout>
    );
  }
  if (load.status === 'error') {
    return (
      <Layout title={TITLE}>
        <Alert tone="error">{load.message}</Alert>
      </Layout>
    );
  }

  if (moved !== null) {
    return (
      <Layout title={TITLE} maxWidth="lg">
        <SwitchDone account={moved.account} />
      </Layout>
    );
  }

  const { connection, bot } = load;

  // The URL is the flow's place: `?exchange=binance&step=connect`. Anything it names that the
  // strategy or the platform does not offer is ignored, and the user is back at the exchange choice.
  const requested = exchangeIdSchema.safeParse(searchParams.get('exchange'));
  const exchange: ExchangeId | null =
    requested.success &&
    isSupportedExchange(requested.data) &&
    bot.supportedExchanges.includes(requested.data)
      ? requested.data
      : null;
  const step = parseStep(searchParams.get('step'));

  // The confirmation exists only for a key this page checked: after a refresh there is none, and
  // the user is back at the key form.
  const confirming =
    exchange !== null && step === 'confirm' && checked !== null && checked.exchange === exchange;
  const wizardStep: WizardStep = step === 'confirm' ? 'connect' : (step ?? 1);

  const goTo = (screen: Screen) => {
    if (exchange !== null) setSearchParams({ exchange, step: String(screen) });
  };

  const leaveExchange = () => {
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
   * The bot is on another account than the one this page showed. Show what is connected now, so
   * the next confirmation is of what the user can see. And if that is the very account this page
   * was moving the bot to - an earlier try whose answer got lost, or another tab - the move is
   * done, not failed.
   */
  const showWhatIsConnected = async (sent: Checked) => {
    let fresh: Connection;
    try {
      fresh = await client.getConnection(connection.id);
    } catch (error) {
      // Not able to look: if the bot is gone there is nothing left to move, and if the email is
      // not verified the user is sent to do that; anything else leaves the failure on screen.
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
    setSubmitting(true);
    setFailure(null);
    try {
      const updated = await client.switchConnectionAccount(connection.id, {
        exchange: checked.exchange,
        ...checked.values,
        // Which account the user was shown: the move is refused if the bot is elsewhere by now.
        expectedAccount: connection.account.token,
      });
      // Moved. The secret is no longer needed on this page: drop it.
      setChecked(null);
      setMoved(updated);
    } catch (error) {
      if (redirectOnUnverified(error)) return;
      setFailure(failureOf(error));
      if (error instanceof ApiError && error.code === 'ACCOUNT_CHANGED_CONCURRENTLY') {
        await showWhatIsConnected(checked);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout title={TITLE} maxWidth="lg">
      <div className="flex flex-col gap-1 text-ink-muted">
        <p>
          בוט: {/* A strategy that was switched off has no page to go to. */}
          {bot.status === 'active' ? (
            <Link
              to={`/strategies/${bot.id}`}
              className="font-medium text-ink underline underline-offset-4"
            >
              {bot.name}
            </Link>
          ) : (
            <span className="font-medium text-ink">{bot.name}</span>
          )}{' '}
          · {bot.symbol} · {bot.timeframe}
        </p>
        <p>
          מחובר כרגע ל-{EXCHANGE_NAMES[connection.account.exchange]} · {connection.account.label}
        </p>
      </div>

      <section className="flex flex-col gap-4 border-t border-line pt-8">
        {!confirming && (
          <Alert tone="info" silent>
            שום דבר לא נשמר עד שתאשרו בסוף. אם תעזבו באמצע, הבוט ימשיך כמו שהוא על החשבון הנוכחי.{' '}
            <Link to="/bots" className="font-medium underline underline-offset-4">
              ביטול וחזרה לבוטים
            </Link>
          </Alert>
        )}

        {exchange === null ? (
          <ExchangePicker
            supportedExchanges={bot.supportedExchanges}
            onPick={(picked) => setSearchParams({ exchange: picked })}
          />
        ) : confirming ? (
          <SwitchConfirm
            from={connection.account}
            to={{ exchange: checked.exchange, label: checked.values.label }}
            submitting={submitting}
            failure={failure}
            onConfirm={() => void handleConfirm()}
            onBack={() => {
              setFailure(null);
              goTo('connect');
            }}
          />
        ) : (
          <GuideWizard
            key={exchange}
            exchange={exchange}
            step={wizardStep}
            onStep={goTo}
            onLeave={leaveExchange}
            keyStep={(props) => (
              <SwitchKeyStep
                {...props}
                connectionId={connection.id}
                exchange={exchange}
                initial={checked?.exchange === exchange ? checked.values : undefined}
                onChecked={(values) => handleChecked(exchange, values)}
              />
            )}
          />
        )}
      </section>
    </Layout>
  );
};
