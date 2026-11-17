import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { exchangeIdSchema, isSupportedExchange } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import type { CatalogBot, Connection } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Layout } from '../../components/layout/Layout.js';
import { LoadingState } from '../../components/ui/LoadingState.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { NotFoundPage } from '../system/NotFoundPage.js';
import { ExchangePicker } from '../../components/exchange-account/ExchangePicker.js';
import { GuideWizard } from '../../components/exchange-account/GuideWizard.js';
import { StartKeyStep } from './StartKeyStep.js';
import { parseWizardStep } from '../../components/exchange-account/wizardStep.js';

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'not-found' }
  | { readonly status: 'error'; readonly message: string }
  | {
      readonly status: 'ready';
      readonly bot: CatalogBot;
      readonly connections: readonly Connection[];
    };

/** The path that starts a bot on a strategy: the exchange, its guide, the sub-account with its key, and the confirmation. */
export const StartTradingPage = () => {
  const { id } = useParams<{ id: string }>();
  const client = useBotsClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

  const [load, setLoad] = useState<Load>({ status: 'loading' });

  useEffect(() => {
    if (id === undefined) return;
    let cancelled = false;

    Promise.all([client.getBot(id), client.listConnections()])
      .then(([bot, connections]) => {
        if (cancelled) return;
        setLoad({ status: 'ready', bot, connections });
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        if (error instanceof ApiError && error.status === 404) {
          setLoad({ status: 'not-found' });
          return;
        }
        setLoad({ status: 'error', message: describeError(error) });
      });

    return () => {
      cancelled = true;
    };
  }, [id, client, redirectOnUnverified]);

  if (id === undefined || load.status === 'not-found') return <NotFoundPage />;
  if (load.status === 'loading') {
    return (
      <Layout title="התחלת מסחר">
        <LoadingState />
      </Layout>
    );
  }
  if (load.status === 'error') {
    return (
      <Layout title="התחלת מסחר">
        <Alert tone="error">{load.message}</Alert>
      </Layout>
    );
  }

  const { bot, connections } = load;
  // A user runs a strategy once: do not offer the flow at all when they already have a bot on it.
  const alreadyRunning = connections.some((connection) => connection.botId === bot.id);

  // The URL is the flow's state: `?exchange=binance&step=3`. Anything it names that the strategy
  // or the platform does not offer is ignored, and the user is back at the exchange choice.
  const requested = exchangeIdSchema.safeParse(searchParams.get('exchange'));
  const exchange: ExchangeId | null =
    requested.success &&
    isSupportedExchange(requested.data) &&
    bot.supportedExchanges.includes(requested.data)
      ? requested.data
      : null;
  const step = parseWizardStep(searchParams.get('step'));

  const pickExchange = (id: ExchangeId) => setSearchParams({ exchange: id });
  const chooseExchange = () => setSearchParams({});

  return (
    <Layout title="התחלת מסחר" maxWidth="lg">
      <p className="text-ink-muted">
        אסטרטגיה:{' '}
        <Link
          to={`/strategies/${bot.id}`}
          className="font-medium text-ink underline underline-offset-4"
        >
          {bot.name}
        </Link>{' '}
        · {bot.symbol} · {bot.timeframe}
      </p>

      <section className="flex flex-col gap-4 border-t border-line pt-8">
        {bot.status !== 'active' ? (
          <Alert tone="info">האסטרטגיה אינה פעילה כרגע, ולכן אי אפשר להתחיל לסחור בה.</Alert>
        ) : alreadyRunning ? (
          <Alert tone="info">
            כבר יש לך בוט על האסטרטגיה הזו.{' '}
            <Link to="/bots" className="font-medium underline underline-offset-4">
              לבוטים שלי
            </Link>
          </Alert>
        ) : exchange === null ? (
          <ExchangePicker supportedExchanges={bot.supportedExchanges} onPick={pickExchange} />
        ) : (
          <GuideWizard
            key={exchange}
            exchange={exchange}
            step={step ?? 1}
            onStep={(next) => setSearchParams({ exchange, step: String(next) })}
            onLeave={chooseExchange}
            keyStep={(props) => <StartKeyStep bot={bot} exchange={exchange} {...props} />}
          />
        )}
      </section>
    </Layout>
  );
};
