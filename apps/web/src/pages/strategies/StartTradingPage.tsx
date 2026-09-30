import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { EXCHANGE_NAMES, exchangeIdSchema, isSupportedExchange } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import type { CatalogBot, Connection, ExchangeAccount } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/Alert.js';
import { Button } from '../../components/Button.js';
import { Layout } from '../../components/Layout.js';
import { LoadingState } from '../../components/LoadingState.js';
import { TextButton } from '../../components/TextButton.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { NotFoundPage } from '../NotFoundPage.js';
import { ExchangePicker } from './ExchangePicker.js';
import { ExistingAccountForm } from './ExistingAccountForm.js';
import { GuideWizard, type WizardStep } from './GuideWizard.js';

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'not-found' }
  | { readonly status: 'error'; readonly message: string }
  | {
      readonly status: 'ready';
      readonly bot: CatalogBot;
      readonly accounts: readonly ExchangeAccount[];
      readonly connections: readonly Connection[];
    };

export const StartTradingPage = () => {
  const { id } = useParams<{ id: string }>();
  const client = useBotsClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

  const [load, setLoad] = useState<Load>({ status: 'loading' });

  useEffect(() => {
    if (id === undefined) return;
    let cancelled = false;

    Promise.all([client.getBot(id), client.listExchangeAccounts(), client.listConnections()])
      .then(([bot, accounts, connections]) => {
        if (cancelled) return;
        setLoad({ status: 'ready', bot, accounts, connections });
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

  const { bot, accounts, connections } = load;
  // One sub-account runs one bot, and a user runs a strategy once: offer only free accounts, and
  // do not offer the form at all when they already have a bot on this strategy.
  const takenAccountIds = new Set(connections.map((connection) => connection.exchangeAccountId));
  const alreadyRunning = connections.some((connection) => connection.botId === bot.id);
  const eligibleAccounts = accounts.filter(
    (account) =>
      account.isUsable &&
      bot.supportedExchanges.includes(account.exchange) &&
      !takenAccountIds.has(account.id),
  );

  // The URL is the flow's state: `?exchange=binance&step=3`. Anything it names that the strategy
  // or the platform does not offer is ignored, and the user is back at the exchange choice.
  const requested = exchangeIdSchema.safeParse(searchParams.get('exchange'));
  const exchange: ExchangeId | null =
    requested.success &&
    isSupportedExchange(requested.data) &&
    bot.supportedExchanges.includes(requested.data)
      ? requested.data
      : null;
  const step = parseStep(searchParams.get('step'));
  const freeAccounts =
    exchange === null ? [] : eligibleAccounts.filter((a) => a.exchange === exchange);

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
          <ExchangePicker bot={bot} onPick={pickExchange} />
        ) : step === null && freeAccounts.length > 0 ? (
          <div className="flex max-w-md flex-col gap-6">
            <h2 className="text-lg font-semibold tracking-tight">
              תת-חשבון ב-{EXCHANGE_NAMES[exchange]}
            </h2>
            <ExistingAccountForm botId={bot.id} accounts={freeAccounts} />
            <div className="flex flex-col items-start gap-3 border-t border-line pt-6">
              <p className="text-ink-muted">או חברו תת-חשבון חדש, עם מדריך שלב אחר שלב.</p>
              <Button variant="secondary" onClick={() => setSearchParams({ exchange, step: '1' })}>
                חיבור תת-חשבון חדש
              </Button>
              <TextButton className="-ms-3" onClick={chooseExchange}>
                בחירת בורסה אחרת
              </TextButton>
            </div>
          </div>
        ) : (
          <GuideWizard
            key={exchange}
            bot={bot}
            exchange={exchange}
            step={step ?? 1}
            onStep={(next) => setSearchParams({ exchange, step: String(next) })}
            onLeave={() =>
              freeAccounts.length > 0 ? setSearchParams({ exchange }) : chooseExchange()
            }
          />
        )}
      </section>
    </Layout>
  );
};

/** `?step=3` is a guide screen and `?step=connect` the last one; anything else is no step. */
const parseStep = (raw: string | null): WizardStep | null => {
  if (raw === 'connect') return 'connect';
  if (raw !== null && /^[1-9][0-9]{0,2}$/.test(raw)) return Number(raw);
  return null;
};
