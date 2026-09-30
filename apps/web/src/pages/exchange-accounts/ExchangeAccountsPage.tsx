import { useEffect, useState } from 'react';
import { EXCHANGE_NAMES } from '@app/shared';
import { describeError } from '../../api/messages.js';
import type { ExchangeAccount } from '../../api/botsClient.js';
import { Alert } from '../../components/Alert.js';
import { Button } from '../../components/Button.js';
import { Input } from '../../components/Input.js';
import { Layout } from '../../components/Layout.js';
import { TextButton } from '../../components/TextButton.js';
import { LoadingState } from '../../components/LoadingState.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { ExchangeAccountForm } from './ExchangeAccountForm.js';
import { validateLabel } from './validation.js';

interface AccountRowProps {
  readonly account: ExchangeAccount;
  readonly onDelete: (id: string) => Promise<void>;
  readonly onRename: (id: string, label: string) => Promise<void>;
}

const AccountRow = ({ account, onDelete, onRename }: AccountRowProps) => {
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [renaming, setRenaming] = useState(false);
  const [labelValue, setLabelValue] = useState(account.label);
  const [labelError, setLabelError] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  const handleDelete = async () => {
    setDeleting(true);
    setError(null);
    try {
      await onDelete(account.id);
    } catch (err) {
      if (redirectOnUnverified(err)) return;
      setDeleting(false);
      setError(describeError(err));
    }
  };

  const startRename = () => {
    setLabelValue(account.label);
    setLabelError(undefined);
    setRenaming(true);
  };

  const handleRename = async () => {
    const validationError = validateLabel(labelValue);
    if (validationError !== undefined) {
      setLabelError(validationError);
      return;
    }
    setSaving(true);
    try {
      await onRename(account.id, labelValue.trim());
      setRenaming(false);
    } catch (err) {
      if (redirectOnUnverified(err)) return;
      setLabelError(describeError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <div className="flex items-start justify-between gap-4">
        {renaming ? (
          <div className="flex-1">
            <Input
              label="שם חדש לחשבון"
              name={`label-${account.id}`}
              value={labelValue}
              onChange={(event) => {
                setLabelValue(event.target.value);
                setLabelError(undefined);
              }}
              error={labelError}
              disabled={saving}
              autoFocus
            />
          </div>
        ) : (
          <div>
            <p className="font-medium">{account.label}</p>
            <p className="text-sm text-ink-muted">
              {EXCHANGE_NAMES[account.exchange]} · {account.subAccountRef}
            </p>
          </div>
        )}
        {!account.isUsable && (
          <span className="shrink-0 rounded-full bg-down/10 px-2.5 py-1 text-xs font-medium text-ink">
            לא תקין
          </span>
        )}
      </div>

      {error !== null && <Alert tone="error">{error}</Alert>}

      {renaming ? (
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            onClick={handleRename}
            loading={saving}
            className="h-9 px-4 text-sm"
          >
            שמירה
          </Button>
          <Button
            variant="secondary"
            disabled={saving}
            onClick={() => setRenaming(false)}
            className="h-9 px-4 text-sm"
          >
            ביטול
          </Button>
        </div>
      ) : confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink-muted">למחוק את החשבון?</span>
          <Button
            variant="secondary"
            onClick={handleDelete}
            loading={deleting}
            className="h-9 px-4 text-sm"
          >
            כן, למחוק
          </Button>
          <Button
            variant="secondary"
            onClick={() => setConfirming(false)}
            disabled={deleting}
            autoFocus
            className="h-9 px-4 text-sm"
          >
            ביטול
          </Button>
        </div>
      ) : (
        <div className="-ms-3 flex items-center">
          <TextButton onClick={startRename}>שינוי שם</TextButton>
          <TextButton tone="danger" onClick={() => setConfirming(true)}>
            מחיקה
          </TextButton>
        </div>
      )}
    </li>
  );
};

export const ExchangeAccountsPage = () => {
  const client = useBotsClient();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

  const [accounts, setAccounts] = useState<readonly ExchangeAccount[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    client
      .listExchangeAccounts()
      .then((list) => {
        if (!cancelled) setAccounts(list);
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoadError(describeError(error));
        setAccounts([]);
      });

    return () => {
      cancelled = true;
    };
  }, [client, redirectOnUnverified]);

  const handleDelete = async (id: string) => {
    await client.deleteExchangeAccount(id);
    setAccounts((current) => (current ?? []).filter((account) => account.id !== id));
  };

  const handleRename = async (id: string, label: string) => {
    const renamed = await client.renameExchangeAccount(id, label);
    setAccounts((current) =>
      (current ?? []).map((account) => (account.id === id ? renamed : account)),
    );
  };

  return (
    <Layout title="חשבונות בורסה" maxWidth="lg">
      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold tracking-tight">החשבונות שלי</h2>

        {accounts === null && <LoadingState />}

        {accounts !== null && loadError !== null && <Alert tone="error">{loadError}</Alert>}

        {accounts !== null && loadError === null && accounts.length === 0 && (
          <p className="text-ink-muted">עדיין לא חיברת חשבון בורסה.</p>
        )}

        {accounts !== null && accounts.length > 0 && (
          <ul className="flex flex-col gap-3">
            {accounts.map((account) => (
              <AccountRow
                key={account.id}
                account={account}
                onDelete={handleDelete}
                onRename={handleRename}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-4 border-t border-line pt-8">
        <h2 className="text-lg font-semibold tracking-tight">חיבור חשבון חדש</h2>

        {/* Gated on the initial load finishing: submitting before the list
            arrives could see the GET's (older) snapshot overwrite state and
            make the just-created account vanish from the screen. */}
        {accounts === null ? (
          <LoadingState />
        ) : (
          <ExchangeAccountForm
            submitLabel="חיבור חשבון"
            onCreated={(created) => setAccounts((current) => [...(current ?? []), created])}
          />
        )}
      </section>
    </Layout>
  );
};
