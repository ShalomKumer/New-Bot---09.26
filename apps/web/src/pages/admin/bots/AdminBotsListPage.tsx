import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { AdminBot } from '../../../api/botsClient.js';
import { describeError } from '../../../api/messages.js';
import { Alert } from '../../../components/Alert.js';
import { buttonClassName } from '../../../components/Button.js';
import { Layout } from '../../../components/Layout.js';
import { LoadingState } from '../../../components/LoadingState.js';
import { useBotsClient } from '../../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../../hooks/useRedirectOnEmailNotVerified.js';
import { BOT_STATUS_LABELS, BOT_STATUS_TONES } from './statusDisplay.js';

export const AdminBotsListPage = () => {
  const client = useBotsClient();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

  const [bots, setBots] = useState<readonly AdminBot[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    client.admin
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
    <Layout title="ניהול בוטים" maxWidth="lg">
      <div className="flex items-center justify-between gap-4">
        <p className="text-ink-muted">כל הבוטים, כולל טיוטות והוצאו משימוש.</p>
        <Link to="/admin/bots/new" className={buttonClassName('primary')}>
          בוט חדש
        </Link>
      </div>

      {bots === null && <LoadingState />}

      {bots !== null && loadError !== null && <Alert tone="error">{loadError}</Alert>}

      {bots !== null && loadError === null && bots.length === 0 && (
        <p className="text-ink-muted">עדיין לא נוצרו בוטים.</p>
      )}

      {bots !== null && bots.length > 0 && (
        <ul className="flex flex-col gap-3">
          {bots.map((bot) => (
            <li key={bot.id}>
              <Link
                to={`/admin/bots/${bot.id}`}
                className="flex items-center justify-between gap-4 rounded-xl border border-line p-4 transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <div>
                  <p className="font-medium">{bot.name}</p>
                  <p dir="ltr" className="text-end text-sm text-ink-muted">
                    {bot.key}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${BOT_STATUS_TONES[bot.status]}`}
                >
                  {BOT_STATUS_LABELS[bot.status]}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Layout>
  );
};
