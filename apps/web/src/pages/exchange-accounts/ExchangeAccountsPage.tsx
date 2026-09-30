import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { SUPPORTED_EXCHANGES } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import type { ExchangeAccount } from '../../api/botsClient.js';
import { Alert } from '../../components/Alert.js';
import { Button } from '../../components/Button.js';
import { Input } from '../../components/Input.js';
import { Layout } from '../../components/Layout.js';
import { LoadingState } from '../../components/LoadingState.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import {
  validateApiKey,
  validateApiSecret,
  validateLabel,
  validateSubAccountRef,
} from './validation.js';

type Field = 'label' | 'subAccountRef' | 'apiKey' | 'apiSecret';
type Values = Record<Field, string>;
type Errors = Partial<Record<Field, string | undefined>>;

const EMPTY: Values = { label: '', subAccountRef: '', apiKey: '', apiSecret: '' };

const EXCHANGE_NAMES: Readonly<Record<ExchangeId, string>> = {
  binance: 'Binance',
  bybit: 'Bybit',
};

const SERVER_FIELD_MESSAGES: Readonly<Record<Field, string>> = {
  label: 'השם אינו תקין',
  subAccountRef: 'מזהה חשבון המשנה אינו תקין',
  apiKey: 'מפתח ה-API אינו תקין',
  apiSecret: 'סוד ה-API אינו תקין',
};

const validate = (values: Values): Errors => ({
  label: validateLabel(values.label),
  subAccountRef: validateSubAccountRef(values.subAccountRef),
  apiKey: validateApiKey(values.apiKey),
  apiSecret: validateApiSecret(values.apiSecret),
});

const hasErrors = (errors: Errors): boolean =>
  Object.values(errors).some((message) => message !== undefined);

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
          <span className="shrink-0 rounded-full bg-down/10 px-2.5 py-1 text-xs font-medium text-down">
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
            className="h-9 px-4 text-sm"
          >
            ביטול
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={startRename}
            className="self-start text-sm font-medium text-accent underline-offset-4 hover:underline"
          >
            שינוי שם
          </button>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="self-start text-sm font-medium text-down underline-offset-4 hover:underline"
          >
            מחיקה
          </button>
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

  const [exchange, setExchange] = useState<ExchangeId>(SUPPORTED_EXCHANGES[0] ?? 'binance');
  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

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

  const showFailure = (error: unknown) => {
    const invalid = invalidFieldsOf(error);
    if (invalid.size > 0) {
      const next: Errors = {};
      for (const field of ['label', 'subAccountRef', 'apiKey', 'apiSecret'] as const) {
        if (invalid.has(field)) next[field] = SERVER_FIELD_MESSAGES[field];
      }
      setErrors(next);
      if (hasErrors(next)) return;
    }
    setFormError(describeError(error));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const nextErrors = validate(values);
    if (hasErrors(nextErrors)) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const created = await client.createExchangeAccount({
        exchange,
        label: values.label.trim(),
        subAccountRef: values.subAccountRef.trim(),
        apiKey: values.apiKey,
        apiSecret: values.apiSecret,
      });
      setAccounts((current) => [...(current ?? []), created]);
      setValues(EMPTY);
    } catch (error) {
      if (redirectOnUnverified(error)) return;
      showFailure(error);
    } finally {
      setSubmitting(false);
    }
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
          <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
            {formError !== null && <Alert tone="error">{formError}</Alert>}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="exchange" className="text-sm font-medium">
                בורסה
              </label>
              <select
                id="exchange"
                value={exchange}
                onChange={(event) => setExchange(event.target.value as ExchangeId)}
                disabled={submitting}
                className="h-11 w-full rounded-xl border border-line bg-surface px-4 text-base text-ink transition-colors focus:outline-2 focus:outline-offset-0 focus:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
              >
                {SUPPORTED_EXCHANGES.map((id) => (
                  <option key={id} value={id}>
                    {EXCHANGE_NAMES[id]}
                  </option>
                ))}
              </select>
            </div>

            <Input
              label="שם החשבון"
              name="label"
              placeholder='לדוגמה: "חשבון בוט BTC"'
              value={values.label}
              onChange={update('label')}
              error={errors.label}
              disabled={submitting}
            />
            <Input
              label="מזהה חשבון המשנה"
              name="subAccountRef"
              dir="ltr"
              autoComplete="off"
              value={values.subAccountRef}
              onChange={update('subAccountRef')}
              error={errors.subAccountRef}
              disabled={submitting}
            />
            <Input
              label="מפתח API"
              name="apiKey"
              dir="ltr"
              autoComplete="off"
              value={values.apiKey}
              onChange={update('apiKey')}
              error={errors.apiKey}
              disabled={submitting}
            />
            <Input
              label="סוד API"
              type="password"
              name="apiSecret"
              autoComplete="off"
              value={values.apiSecret}
              onChange={update('apiSecret')}
              error={errors.apiSecret}
              disabled={submitting}
            />

            <Button type="submit" loading={submitting} className="mt-1 w-full">
              חיבור חשבון
            </Button>
          </form>
        )}
      </section>
    </Layout>
  );
};
