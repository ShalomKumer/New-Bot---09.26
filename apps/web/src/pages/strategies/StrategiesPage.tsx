import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { AdminBot, CatalogBot } from '../../api/botsClient.js';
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
import { BOT_STATUS_LABELS, BOT_STATUS_TONES } from './statusDisplay.js';

/** The list of strategies, each with its state and the way to its page. */
export const StrategiesPage = () => {
  const client = useBotsClient();
  const { loading: authLoading } = useAuth();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const { isAdmin, needsTwoFactor } = useAdminAccess();

  const [strategies, setStrategies] = useState<readonly (CatalogBot | AdminBot)[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;

    // An admin also sees drafts and switched-off strategies, which the catalog hides.
    const request: Promise<readonly (CatalogBot | AdminBot)[]> = isAdmin
      ? client.admin.listBots()
      : client.listBots();
    request
      .then((list) => {
        if (!cancelled) setStrategies(list);
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoadError(describeError(error));
        setStrategies([]);
      });

    return () => {
      cancelled = true;
    };
  }, [client, isAdmin, authLoading, redirectOnUnverified]);

  return (
    <Layout title="אסטרטגיות" maxWidth="lg">
      {needsTwoFactor && <TwoFactorNotice />}
      {isAdmin && (
        <div className="flex items-center justify-between gap-4">
          <p className="text-ink-muted">
            כמנהלים אתם רואים את כל האסטרטגיות, כולל טיוטות ואסטרטגיות לא פעילות.
          </p>
          <Link to="/strategies/new" className={buttonClassName('primary', 'shrink-0')}>
            אסטרטגיה חדשה
          </Link>
        </div>
      )}

      {strategies === null && <LoadingState />}

      {strategies !== null && loadError !== null && <Alert tone="error">{loadError}</Alert>}

      {strategies !== null && loadError === null && strategies.length === 0 && (
        <p className="text-ink-muted">
          {isAdmin ? 'עדיין לא נוצרו אסטרטגיות.' : 'אין עדיין אסטרטגיות זמינות.'}
        </p>
      )}

      {strategies !== null && strategies.length > 0 && (
        <ul role="list" className="flex flex-col gap-3">
          {strategies.map((strategy) => (
            // One link covers the whole card (the heading link's ::after); the start button sits
            // above it, so a card is never a link nested inside a link.
            <li
              key={strategy.id}
              className="relative flex flex-col gap-3 rounded-xl border border-line p-4 transition-colors hover:bg-surface-secondary sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <h2 className="font-medium">
                  <Link
                    to={`/strategies/${strategy.id}`}
                    className="outline-hidden after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-accent"
                  >
                    {strategy.name}
                  </Link>
                </h2>
                {strategy.shortDescription !== undefined && (
                  <p className="text-sm text-ink-muted">{strategy.shortDescription}</p>
                )}
                <p className="text-sm text-ink-muted">
                  {strategy.symbol} · {strategy.timeframe}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                {isAdmin && (
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-medium ${BOT_STATUS_TONES[strategy.status]}`}
                  >
                    {BOT_STATUS_LABELS[strategy.status]}
                  </span>
                )}
                {strategy.status === 'active' && (
                  <Link
                    to={`/strategies/${strategy.id}/start`}
                    aria-label={`להתחיל לסחור באסטרטגיה ${strategy.name}`}
                    className={buttonClassName('primary', 'relative z-10 h-9 px-4 text-sm')}
                  >
                    להתחיל לסחור
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Layout>
  );
};
