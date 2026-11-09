import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../ui/Alert.js';
import { Button } from '../ui/Button.js';
import { Input } from '../ui/Input.js';
import { RiskCheckbox } from '../form/LegalCheckboxes.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import {
  validateApiKey,
  validateApiSecret,
  validateLabel,
  validateSubAccountRef,
} from './accountValidation.js';

type Field = 'label' | 'subAccountRef' | 'apiKey' | 'apiSecret';

/** What the form collects: the sub-account and its key. Names are trimmed; the key is as typed. */
export type AccountFormValues = Readonly<Record<Field, string>>;
type Errors = Partial<Record<Field, string | undefined>>;

const EMPTY: AccountFormValues = { label: '', subAccountRef: '', apiKey: '', apiSecret: '' };
const FIELDS: readonly Field[] = ['label', 'subAccountRef', 'apiKey', 'apiSecret'];

const SERVER_FIELD_MESSAGES: Readonly<Record<Field, string>> = {
  label: 'השם אינו תקין',
  subAccountRef: 'מזהה חשבון המשנה אינו תקין',
  apiKey: 'מפתח ה-API אינו תקין',
  apiSecret: 'סוד ה-API אינו תקין',
};

/** The message of each field of the key form that fails its rule; a field that passes has none. */
const validate = (values: AccountFormValues): Errors => ({
  label: validateLabel(values.label),
  subAccountRef: validateSubAccountRef(values.subAccountRef),
  apiKey: validateApiKey(values.apiKey),
  apiSecret: validateApiSecret(values.apiSecret),
});

/** Whether any field of the form has a message. */
const hasErrors = (errors: Errors): boolean =>
  Object.values(errors).some((message) => message !== undefined);

export interface AccountFormProps {
  /** What the one button says, because it is the caller that knows what pressing it does. */
  readonly submitLabel: string;
  /** Values to start from, e.g. when the user comes back to change what they typed. */
  readonly initial?: AccountFormValues;
  /**
   * Adds the box for the risk disclosure above the button, and keeps the form from being sent until
   * it is ticked. For starting a bot - a bot that moves to another account has been started already.
   */
  readonly requireRisk?: boolean;
  /**
   * Does what the form is for with the typed values. Resolves when it worked; rejects with the
   * API's error otherwise, and the form then keeps what was typed for another try.
   */
  readonly onSubmit: (values: AccountFormValues) => Promise<void>;
}

/**
 * The sub-account and its key: four fields, checked here for the obvious mistakes and by the API
 * for everything else. Starting a bot and moving one to another account both end in this form -
 * what they do with it differs, and that is the caller's. The secret is dropped from memory once
 * the caller has it.
 */
export const AccountForm = ({
  submitLabel,
  initial = EMPTY,
  requireRisk = false,
  onSubmit,
}: AccountFormProps) => {
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  const [values, setValues] = useState<AccountFormValues>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [riskTicked, setRiskTicked] = useState(false);
  const [riskError, setRiskError] = useState<string | undefined>(undefined);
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
    if (submitting) return;
    setFormError(null);

    const nextErrors = validate(values);
    const riskMissing = requireRisk && !riskTicked;
    if (hasErrors(nextErrors) || riskMissing) {
      setErrors(nextErrors);
      setRiskError(riskMissing ? 'יש לאשר את גילוי הסיכונים כדי להתחיל' : undefined);
      focusFirstInvalid();
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        label: values.label.trim(),
        subAccountRef: values.subAccountRef.trim(),
        apiKey: values.apiKey,
        apiSecret: values.apiSecret,
      });
    } catch (error) {
      if (!redirectOnUnverified(error)) {
        showFailure(error);
        focusFirstInvalid();
      }
      setSubmitting(false);
      return;
    }

    // Done. The secret is no longer needed here: drop it.
    setValues(EMPTY);
    setSubmitting(false);
  };

  return (
    <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
      {formError !== null && <Alert tone="error">{formError}</Alert>}

      <Input
        label="שם התת-חשבון"
        name="label"
        placeholder='לדוגמה: "חשבון בוט BTC"'
        value={values.label}
        onChange={update('label')}
        error={errors.label}
        readOnly={submitting}
      />
      <Input
        label="מזהה חשבון המשנה"
        name="subAccountRef"
        dir="ltr"
        autoComplete="off"
        value={values.subAccountRef}
        onChange={update('subAccountRef')}
        error={errors.subAccountRef}
        readOnly={submitting}
      />
      <Input
        label="מפתח API"
        name="apiKey"
        dir="ltr"
        autoComplete="off"
        value={values.apiKey}
        onChange={update('apiKey')}
        error={errors.apiKey}
        readOnly={submitting}
      />
      <Input
        label="סוד API"
        type="password"
        name="apiSecret"
        autoComplete="off"
        value={values.apiSecret}
        onChange={update('apiSecret')}
        error={errors.apiSecret}
        readOnly={submitting}
      />

      {requireRisk && (
        <RiskCheckbox
          name="riskAccepted"
          checked={riskTicked}
          onChange={(event) => {
            setRiskTicked(event.target.checked);
            setRiskError(undefined);
          }}
          error={riskError}
          locked={submitting}
        />
      )}

      <Button type="submit" loading={submitting} className="mt-1 w-full">
        {submitLabel}
      </Button>
    </form>
  );
};
