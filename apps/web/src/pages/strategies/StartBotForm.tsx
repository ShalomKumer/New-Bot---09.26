import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { useNavigate } from 'react-router';
import type { ExchangeId } from '@app/shared';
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
} from './accountValidation.js';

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

export interface StartBotFormProps {
  readonly botId: string;
  /** The exchange the sub-account is on: the guided flow has already chosen it. */
  readonly exchange: ExchangeId;
}

/**
 * The last screen of starting a bot: the sub-account and its key, sent with the strategy in one
 * request. The API checks the key with the exchange and refuses one that can withdraw, and stores
 * the bot and its sub-account together or not at all - so a failure leaves nothing behind, and the
 * form keeps what was typed for another try. This only collects the four values.
 */
export const StartBotForm = ({ botId, exchange }: StartBotFormProps) => {
  const client = useBotsClient();
  const navigate = useNavigate();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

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
    try {
      await client.createConnection({
        botId,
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

    // Started. The secret is no longer needed on this page: drop it, then move on to the bots.
    setValues(EMPTY);
    setSubmitting(false);
    navigate('/bots');
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
      {formError !== null && <Alert tone="error">{formError}</Alert>}

      <Input
        label="שם התת-חשבון"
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
        חיבור והתחלת מסחר
      </Button>
    </form>
  );
};
