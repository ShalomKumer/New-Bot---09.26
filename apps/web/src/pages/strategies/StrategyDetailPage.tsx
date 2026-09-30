import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { CatalogBot } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/Alert.js';
import { buttonClassName } from '../../components/Button.js';
import { Layout } from '../../components/Layout.js';
import { LoadingState } from '../../components/LoadingState.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { NotFoundPage } from '../NotFoundPage.js';

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'not-found' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly strategy: CatalogBot };

export const StrategyDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const client = useBotsClient();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

  const [load, setLoad] = useState<Load>({ status: 'loading' });

  useEffect(() => {
    if (id === undefined) return;
    let cancelled = false;

    client
      .getBot(id)
      .then((strategy) => {
        if (!cancelled) setLoad({ status: 'ready', strategy });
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
      <Layout title="אסטרטגיה">
        <LoadingState />
      </Layout>
    );
  }
  if (load.status === 'error') {
    return (
      <Layout title="אסטרטגיה">
        <Alert tone="error">{load.message}</Alert>
      </Layout>
    );
  }

  const { strategy } = load;

  return (
    <Layout title={strategy.name}>
      <div className="flex flex-col gap-2">
        <p className="text-sm text-ink-muted">
          {strategy.symbol} · {strategy.timeframe}
        </p>
        {strategy.description !== undefined && <p className="text-ink">{strategy.description}</p>}
      </div>

      <Link
        to={`/strategies/${strategy.id}/start`}
        className={buttonClassName('primary', 'w-full')}
      >
        להתחיל לסחור
      </Link>
    </Layout>
  );
};
