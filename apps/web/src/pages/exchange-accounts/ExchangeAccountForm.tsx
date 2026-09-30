import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { EXCHANGE_NAMES, SUPPORTED_EXCHANGES } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import type { ExchangeAccount } from '../../api/botsClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/Alert.js';
import { Button } from '../../components/Button.js';
import { Input } from '../../components/Input.js';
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
const FIELDS: readonly Field[] = ['label', 'subAccountRef', 'apiKey', 'apiSecret'];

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

export interface ExchangeAccountFormProps {
  /** A fixed exchange (no picker), or omitted to let the user choose among the supported ones. */
  readonly exchange?: ExchangeId;
  readonly submitLabel: string;
  /** Called with the saved account, after the form has cleared the key and secret it held. */
  readonly onCreated: (account: ExchangeAccount) => void;
}

/**
 * The form that saves an exchange account. The API checks the key with the exchange and refuses
 * one that can withdraw before anything is stored; this only collects the four values.
 */
export const ExchangeAccountForm = ({
  exchange: fixedExchange,
  submitLabel,
  onCreated,
}: ExchangeAccountFormProps) => {
  const client = useBotsClient();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

  const [pickedExchange, setPickedExchange] = useState<ExchangeId>(
    SUPPORTED_EXCHANGES[0] ?? 'binance',
  );
  const exchange = fixedExchange ?? pickedExchange;

  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const showFailure = (error: unknown) => {
    const invalid = invalidFieldsOf(error);
    if (invalid.size > 0) {
      const next: Errors = {};
      for (const field of FIELDS) {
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
    let created: ExchangeAccount;
    try {
      created = await client.createExchangeAccount({
        exchange,
        label: values.label.trim(),
        subAccountRef: values.subAccountRef.trim(),
        apiKey: values.apiKey,
        apiSecret: values.apiSecret,
      });
    } catch (error) {
      if (!redirectOnUnverified(error)) showFailure(error);
      setSubmitting(false);
      return;
    }

    // Saved. The secret is no longer needed on this page: drop it, and only then hand over - what
    // the caller does next is its own business and never a failure of the save.
    setValues(EMPTY);
    setSubmitting(false);
    onCreated(created);
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
      {formError !== null && <Alert tone="error">{formError}</Alert>}

      {fixedExchange === undefined && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="exchange" className="text-sm font-medium">
            בורסה
          </label>
          <select
            id="exchange"
            value={exchange}
            onChange={(event) => setPickedExchange(event.target.value as ExchangeId)}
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
      )}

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
        {submitLabel}
      </Button>
    </form>
  );
};
