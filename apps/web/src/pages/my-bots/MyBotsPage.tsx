import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router';
import type { Connection, ExchangeAccount } from '../../api/botsClient.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/Alert.js';
import { Button } from '../../components/Button.js';
import { Layout } from '../../components/Layout.js';
import { LoadingState } from '../../components/LoadingState.js';
import { Switch } from '../../components/Switch.js';
import { TextButton } from '../../components/TextButton.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';

const UNKNOWN_STRATEGY_NAME = 'אסטרטגיה שהוסרה';
const UNKNOWN_ACCOUNT_LABEL = 'חשבון שנמחק';

const STRATEGY_OFF_NOTE =
  'האסטרטגיה הושבתה על ידי מנהל ואינה פעילה יותר: היא לא שולחת אותות קנייה ומכירה, ולכן הבוט לא סוחר.';
const ACCOUNT_UNUSABLE_NOTE =
  'חשבון הבורסה אינו תקין כרגע, ולכן אי אפשר להפעיל את הבוט. בדקו את פרטי החיבור אצל הבורסה.';

const BADGE_TONES = {
  strategyOff: 'bg-down/10 text-ink',
  disabled: 'bg-down/10 text-ink',
} as const;

interface BotRowProps {
  readonly connection: Connection;
  readonly accountLabel: string;
  /** True only when the account is known and flagged unusable; a deleted (unknown) account does not block. */
  readonly accountUnusable: boolean;
  readonly onToggleStatus: (id: string, next: 'active' | 'paused') => Promise<void>;
  readonly onDelete: (id: string) => Promise<void>;
}

const BotRow = ({
  connection,
  accountLabel,
  accountUnusable,
  onToggleStatus,
  onDelete,
}: BotRowProps) => {
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const nameId = useId();
  const noteId = useId();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const strategy = connection.bot;
  const strategyOff = strategy === null || strategy.status !== 'active';
  // What the bot is doing, not just what the user last chose: on a switched-off strategy it
  // trades nothing, so it must not read "פעיל" whatever the stored setting is.
  const isOn = connection.status === 'active' && !strategyOff;

  // When the switch cannot be used, say why. A strategy that is off holds the switch either way;
  // a broken exchange account only stops a bot from being turned ON (pausing stays allowed).
  const heldNote = strategyOff
    ? STRATEGY_OFF_NOTE
    : connection.status === 'paused' && accountUnusable
      ? ACCOUNT_UNUSABLE_NOTE
      : null;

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
          <p id={nameId} className="font-medium">
            {strategy?.name ?? UNKNOWN_STRATEGY_NAME}
          </p>
          <p className="text-sm text-ink-muted">{accountLabel}</p>
        </div>
        {strategyOff ? (
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${BADGE_TONES.strategyOff}`}
          >
            האסטרטגיה הושבתה
          </span>
        ) : connection.status === 'disabled' ? (
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${BADGE_TONES.disabled}`}
          >
            מושבת
          </span>
        ) : null}
      </div>

      {connection.status === 'disabled' && connection.disabledReason !== undefined && (
        <p className="text-sm text-ink-muted">{connection.disabledReason}</p>
      )}

      {error !== null && <Alert tone="error">{error}</Alert>}

      {heldNote !== null && (
        <p id={noteId} className="text-sm text-ink-muted">
          {heldNote}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {connection.status !== 'disabled' ? (
          <div className="-ms-1 flex items-center gap-2">
            <Switch
              aria-labelledby={nameId}
              {...(heldNote !== null ? { 'aria-describedby': noteId } : {})}
              checked={isOn}
              blocked={heldNote !== null || confirming}
              busy={busy && !confirming}
              onCheckedChange={(next) =>
                runAction(() => onToggleStatus(connection.id, next ? 'active' : 'paused'))
              }
            />
            <span className="text-sm">{isOn ? 'פעיל' : 'לא פעיל'}</span>
          </div>
        ) : (
          <span />
        )}

        <div className="flex flex-wrap items-center gap-2">
          {confirming ? (
            <>
              <span className="text-sm text-ink-muted">למחוק את הבוט? חשבון הבורסה ישוחרר.</span>
              <Button
                variant="secondary"
                loading={busy}
                onClick={() => runAction(() => onDelete(connection.id))}
                className="h-9 px-4 text-sm"
              >
                כן, למחוק
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => setConfirming(false)}
                autoFocus
                className="h-9 px-4 text-sm"
              >
                ביטול
              </Button>
            </>
          ) : (
            <TextButton tone="danger" onClick={() => setConfirming(true)}>
              מחיקה
            </TextButton>
          )}
        </div>
      </div>
    </li>
  );
};

export const MyBotsPage = () => {
  const client = useBotsClient();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

  const [connections, setConnections] = useState<readonly Connection[] | null>(null);
  const [accounts, setAccounts] = useState<ReadonlyMap<string, ExchangeAccount>>(new Map());
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    Promise.all([client.listConnections(), client.listExchangeAccounts()])
      .then(([connectionList, accountList]) => {
        if (cancelled) return;
        setConnections(connectionList);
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

  const handleDelete = async (id: string) => {
    await client.deleteConnection(id);
    setConnections((current) => (current ?? []).filter((connection) => connection.id !== id));
  };

  const hasSwitchedOffStrategy = (connections ?? []).some(
    (connection) => connection.bot === null || connection.bot.status !== 'active',
  );

  return (
    <Layout title="בוטים" maxWidth="lg">
      {connections === null && <LoadingState />}

      {connections !== null && loadError !== null && <Alert tone="error">{loadError}</Alert>}

      {connections !== null && loadError === null && hasSwitchedOffStrategy && (
        <Alert tone="info">
          אסטרטגיה אחת או יותר הושבתו על ידי מנהל. הבוטים שלהן לא סוחרים, ואפשר למחוק אותם.
        </Alert>
      )}

      {connections !== null && loadError === null && connections.length === 0 && (
        <p className="text-ink-muted">
          עדיין אין לך בוטים.{' '}
          <Link
            to="/strategies"
            className="font-medium text-accent underline-offset-4 hover:underline"
          >
            עברו לאסטרטגיות
          </Link>{' '}
          כדי להתחיל לסחור.
        </p>
      )}

      {connections !== null && connections.length > 0 && (
        <ul className="flex flex-col gap-3">
          {connections.map((connection) => {
            const account = accounts.get(connection.exchangeAccountId);
            return (
              <BotRow
                key={connection.id}
                connection={connection}
                accountLabel={account?.label ?? UNKNOWN_ACCOUNT_LABEL}
                accountUnusable={account?.isUsable === false}
                onToggleStatus={handleToggleStatus}
                onDelete={handleDelete}
              />
            );
          })}
        </ul>
      )}
    </Layout>
  );
};
