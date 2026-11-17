import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { AdminBot, CatalogBot } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { buttonClassName } from '../../components/ui/Button.js';
import { Layout } from '../../components/layout/Layout.js';
import { LoadingState } from '../../components/ui/LoadingState.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { TwoFactorNotice } from '../../components/auth/TwoFactorNotice.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useAdminAccess } from '../../hooks/useAdminAccess.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { NotFoundPage } from '../system/NotFoundPage.js';
import { StrategyAdminPanel } from './StrategyAdminPanel.js';

type Strategy = CatalogBot | AdminBot;

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'not-found' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly strategy: Strategy };

/** Whether a strategy came with the operator's fields (only an admin's answer carries its key). */
const isAdminBot = (strategy: Strategy): strategy is AdminBot => 'key' in strategy;

/** One strategy's page: what it is and the way to start a bot on it, and for an operator the management panel. */
export const StrategyDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const client = useBotsClient();
  const { loading: authLoading } = useAuth();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const { isAdmin, needsTwoFactor } = useAdminAccess();

  const [load, setLoad] = useState<Load>({ status: 'loading' });

  useEffect(() => {
    if (id === undefined || authLoading) return;
    let cancelled = false;

    // An admin also sees drafts and switched-off strategies, which the catalog hides.
    const request: Promise<Strategy> = isAdmin ? client.admin.getBot(id) : client.getBot(id);
    request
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
  }, [id, client, isAdmin, authLoading, redirectOnUnverified]);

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
        {strategy.description !== undefined && (
          <p className="whitespace-pre-line text-ink">{strategy.description}</p>
        )}
      </div>

      {strategy.status === 'active' && (
        <Link
          to={`/strategies/${strategy.id}/start`}
          className={buttonClassName('primary', 'w-full')}
        >
          להתחיל לסחור
        </Link>
      )}

      {needsTwoFactor && <TwoFactorNotice />}

      {isAdmin && isAdminBot(strategy) && (
        <StrategyAdminPanel
          // Keyed by strategy: unsaved edits must never be carried over and saved onto another one.
          key={strategy.id}
          bot={strategy}
          onBotChange={(updated) => setLoad({ status: 'ready', strategy: updated })}
        />
      )}
    </Layout>
  );
};
