import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { CatalogBot, ExchangeAccount } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/Alert.js';
import { Button } from '../../components/Button.js';
import { Layout } from '../../components/Layout.js';
import { LoadingState } from '../../components/LoadingState.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { NotFoundPage } from '../NotFoundPage.js';

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'not-found' }
  | { readonly status: 'error'; readonly message: string }
  | {
      readonly status: 'ready';
      readonly bot: CatalogBot;
      readonly accounts: readonly ExchangeAccount[];
    };

export const StartTradingPage = () => {
  const { id } = useParams<{ id: string }>();
  const client = useBotsClient();
  const navigate = useNavigate();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    if (id === undefined) return;
    let cancelled = false;

    Promise.all([client.getBot(id), client.listExchangeAccounts()])
      .then(([bot, accounts]) => {
        if (cancelled) return;
        setLoad({ status: 'ready', bot, accounts });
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

  const { bot, accounts } = load;
  const eligibleAccounts = accounts.filter(
    (account) => account.isUsable && bot.supportedExchanges.includes(account.exchange),
  );

  const handleConnect = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (selectedAccountId === '') return;

    setConnecting(true);
    setFormError(null);
    try {
      await client.createConnection({ botId: bot.id, exchangeAccountId: selectedAccountId });
      navigate('/bots');
    } catch (error) {
      if (redirectOnUnverified(error)) return;
      setFormError(describeError(error));
    } finally {
      setConnecting(false);
    }
  };

  return (
    <Layout title="התחלת מסחר">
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
        <h2 className="text-lg font-semibold tracking-tight">בחירת תת-חשבון</h2>

        {formError !== null && <Alert tone="error">{formError}</Alert>}

        {bot.status !== 'active' ? (
          <Alert tone="info">האסטרטגיה אינה פעילה כרגע, ולכן אי אפשר להתחיל לסחור בה.</Alert>
        ) : eligibleAccounts.length === 0 ? (
          <Alert tone="info">
            אין לך חשבון בורסה מתאים לאסטרטגיה הזו.{' '}
            <Link to="/exchange-accounts" className="font-medium underline underline-offset-4">
              הוספת חשבון בורסה
            </Link>
          </Alert>
        ) : (
          <form onSubmit={handleConnect} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="exchangeAccountId" className="text-sm font-medium">
                חשבון בורסה
              </label>
              <select
                id="exchangeAccountId"
                value={selectedAccountId}
                onChange={(event) => setSelectedAccountId(event.target.value)}
                disabled={connecting}
                className="h-11 w-full rounded-xl border border-line bg-surface px-4 text-base text-ink transition-colors focus:outline-2 focus:outline-offset-0 focus:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="" disabled>
                  בחרו חשבון
                </option>
                {eligibleAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.label}
                  </option>
                ))}
              </select>
            </div>

            <Button
              type="submit"
              loading={connecting}
              disabled={selectedAccountId === ''}
              className="w-full"
            >
              להתחיל לסחור
            </Button>
          </form>
        )}
      </section>
    </Layout>
  );
};
