import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { CatalogBot } from '../../api/botsClient.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/Alert.js';
import { Layout } from '../../components/Layout.js';
import { SpinnerIcon } from '../../components/icons.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';

const LoadingState = () => (
  <div role="status" aria-label="טוען" className="flex justify-center py-10">
    <SpinnerIcon className="size-8 text-ink-muted" />
  </div>
);

export const BotsCatalogPage = () => {
  const client = useBotsClient();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

  const [bots, setBots] = useState<readonly CatalogBot[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    client
      .listBots()
      .then((list) => {
        if (!cancelled) setBots(list);
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoadError(describeError(error));
        setBots([]);
      });

    return () => {
      cancelled = true;
    };
  }, [client, redirectOnUnverified]);

  return (
    <Layout title="בוטים" maxWidth="lg">
      {bots === null && <LoadingState />}

      {bots !== null && loadError !== null && <Alert tone="error">{loadError}</Alert>}

      {bots !== null && loadError === null && bots.length === 0 && (
        <p className="text-ink-muted">אין עדיין בוטים זמינים.</p>
      )}

      {bots !== null && bots.length > 0 && (
        <ul className="flex flex-col gap-3">
          {bots.map((bot) => (
            <li key={bot.id}>
              <Link
                to={`/bots/${bot.id}`}
                className="flex items-center justify-between gap-4 rounded-xl border border-line p-4 transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <div>
                  <p className="font-medium">{bot.name}</p>
                  {bot.shortDescription !== undefined && (
                    <p className="text-sm text-ink-muted">{bot.shortDescription}</p>
                  )}
                </div>
                <span className="shrink-0 text-sm text-ink-muted">
                  {bot.symbol} · {bot.timeframe}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Layout>
  );
};
