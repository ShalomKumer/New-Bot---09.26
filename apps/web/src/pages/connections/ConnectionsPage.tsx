import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { CatalogBot, Connection, ExchangeAccount } from '../../api/botsClient.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/Alert.js';
import { Button } from '../../components/Button.js';
import { Layout } from '../../components/Layout.js';
import { LoadingState } from '../../components/LoadingState.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';

const STATUS_LABELS: Readonly<Record<Connection['status'], string>> = {
  active: 'פעיל',
  paused: 'מושהה',
  disabled: 'מושבת',
};

const STATUS_TONES: Readonly<Record<Connection['status'], string>> = {
  active: 'bg-up/10 text-up',
  paused: 'bg-accent/10 text-accent',
  disabled: 'bg-down/10 text-down',
};

/** A bot no longer in the catalog (retired) still shows something meaningful. */
const UNKNOWN_BOT_NAME = 'בוט שהוסר מהקטלוג';
const UNKNOWN_ACCOUNT_LABEL = 'חשבון שנמחק';

interface ConnectionRowProps {
  readonly connection: Connection;
  readonly botName: string;
  readonly accountLabel: string;
  /** True only when the account is known and flagged unusable; a deleted (unknown) account does not block. */
  readonly accountUnusable: boolean;
  readonly onToggleStatus: (id: string, next: 'active' | 'paused') => Promise<void>;
  readonly onDisconnect: (id: string) => Promise<void>;
}

const ConnectionRow = ({
  connection,
  botName,
  accountLabel,
  accountUnusable,
  onToggleStatus,
  onDisconnect,
}: ConnectionRowProps) => {
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pausing stays allowed for a broken account; only turning one back on is blocked.
  const resumeBlocked = connection.status === 'paused' && accountUnusable;

  const runAction = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      if (redirectOnUnverified(err)) return;
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-medium">{botName}</p>
          <p className="text-sm text-ink-muted">{accountLabel}</p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${STATUS_TONES[connection.status]}`}
        >
          {STATUS_LABELS[connection.status]}
        </span>
      </div>

      {connection.status === 'disabled' && connection.disabledReason !== undefined && (
        <p className="text-sm text-ink-muted">{connection.disabledReason}</p>
      )}

      {error !== null && <Alert tone="error">{error}</Alert>}

      {resumeBlocked && (
        <p className="text-sm text-ink-muted">
          חשבון הבורסה אינו תקין כרגע, ולכן אי אפשר להפעיל את החיבור. בדקו את פרטי החיבור אצל
          הבורסה.
        </p>
      )}

      {connection.status !== 'disabled' && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            loading={busy && !confirming}
            disabled={confirming || resumeBlocked}
            onClick={() =>
              runAction(() =>
                onToggleStatus(connection.id, connection.status === 'active' ? 'paused' : 'active'),
              )
            }
            className="h-9 px-4 text-sm"
          >
            {connection.status === 'active' ? 'השהיה' : 'הפעלה'}
          </Button>

          {confirming ? (
            <>
              <span className="text-sm text-ink-muted">לנתק את החיבור?</span>
              <Button
                variant="secondary"
                loading={busy}
                onClick={() => runAction(() => onDisconnect(connection.id))}
                className="h-9 px-4 text-sm"
              >
                כן, לנתק
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => setConfirming(false)}
                className="h-9 px-4 text-sm"
              >
                ביטול
              </Button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="text-sm font-medium text-down underline-offset-4 hover:underline"
            >
              ניתוק
            </button>
          )}
        </div>
      )}
    </li>
  );
};

export const ConnectionsPage = () => {
  const client = useBotsClient();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

  const [connections, setConnections] = useState<readonly Connection[] | null>(null);
  const [bots, setBots] = useState<ReadonlyMap<string, CatalogBot>>(new Map());
  const [accounts, setAccounts] = useState<ReadonlyMap<string, ExchangeAccount>>(new Map());
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    Promise.all([client.listConnections(), client.listBots(), client.listExchangeAccounts()])
      .then(([connectionList, botList, accountList]) => {
        if (cancelled) return;
        setConnections(connectionList);
        setBots(new Map(botList.map((bot) => [bot.id, bot])));
        setAccounts(new Map(accountList.map((account) => [account.id, account])));
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoadError(describeError(error));
        setConnections([]);
      });

    return () => {
      cancelled = true;
    };
  }, [client, redirectOnUnverified]);

  const handleToggleStatus = async (id: string, next: 'active' | 'paused') => {
    const updated = await client.changeConnectionStatus(id, next);
    setConnections((current) =>
      (current ?? []).map((connection) => (connection.id === id ? updated : connection)),
    );
  };

  const handleDisconnect = async (id: string) => {
    await client.deleteConnection(id);
    setConnections((current) => (current ?? []).filter((connection) => connection.id !== id));
  };

  return (
    <Layout title="החיבורים שלי" maxWidth="lg">
      {connections === null && <LoadingState />}

      {connections !== null && loadError !== null && <Alert tone="error">{loadError}</Alert>}

      {connections !== null && loadError === null && connections.length === 0 && (
        <p className="text-ink-muted">
          עדיין אין לך חיבורים.{' '}
          <Link to="/bots" className="font-medium text-accent underline-offset-4 hover:underline">
            עברו לקטלוג הבוטים
          </Link>{' '}
          כדי להתחיל.
        </p>
      )}

      {connections !== null && connections.length > 0 && (
        <ul className="flex flex-col gap-3">
          {connections.map((connection) => {
            const account = accounts.get(connection.exchangeAccountId);
            return (
              <ConnectionRow
                key={connection.id}
                connection={connection}
                botName={bots.get(connection.botId)?.name ?? UNKNOWN_BOT_NAME}
                accountLabel={account?.label ?? UNKNOWN_ACCOUNT_LABEL}
                accountUnusable={account?.isUsable === false}
                onToggleStatus={handleToggleStatus}
                onDisconnect={handleDisconnect}
              />
            );
          })}
        </ul>
      )}
    </Layout>
  );
};
