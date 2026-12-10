import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { invalidFieldsOf } from '../api/fieldErrors.js';
import { describeError } from '../api/messages.js';
import { RiskCheckbox } from '../dna/form/RiskCheckbox.js';
import { Button } from '../dna/ui/buttons/Button.js';
import { Alert } from '../dna/ui/feedback/Alert.js';
import { Input } from '../dna/ui/fields/Input.js';
import type { RealMoneyProofInput } from '../api/botsClient.js';
import { useFocusFirstInvalid } from '../hooks/useFocusFirstInvalid.js';
import { useRedirectOnEmailNotVerified } from '../hooks/useRedirectOnEmailNotVerified.js';
import { API_KEY_FIELD_PROPS, API_SECRET_FIELD_PROPS } from '../lib/keyFieldProps.js';
import {
  validateApiKey,
  validateApiSecret,
  validateLabel,
  validateSubAccountRef,
} from './accountValidation.js';
import { RealMoneyProofFields } from './realMoney/RealMoneyProofFields.js';
import { useRealMoneyProof } from './realMoney/useRealMoneyProof.js';

type Field = 'label' | 'subAccountRef' | 'apiKey' | 'apiSecret';

/** What the form collects: the sub-account and its key. Names are trimmed; the key is as typed. */
export type AccountFormValues = Readonly<Record<Field, string>>;
type Errors = Partial<Record<Field, string | undefined>>;

const EMPTY: AccountFormValues = { label: '', subAccountRef: '', apiKey: '', apiSecret: '' };
const FIELDS: readonly Field[] = ['label', 'subAccountRef', 'apiKey', 'apiSecret'];

const SERVER_FIELD_MESSAGES: Readonly<Record<Field, string>> = {
  label: 'השם אינו תקין',
  subAccountRef: 'השם של התת-חשבון בבורסה אינו תקין',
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

export interface AccountKeyFormProps {
  /** What the one button says, because it is the caller that knows what pressing it does. */
  readonly submitLabel: string;
  /** Values to start from, e.g. when the person comes back to change what they typed. */
  readonly initial?: AccountFormValues;
  /**
   * Adds the box for the risk disclosure above the button, and keeps the form from being sent until it is ticked. For starting a bot - a
   * bot that moves to another account has been started already.
   */
  readonly requireRisk?: boolean;
  /**
   * Adds the password and the two-factor code under the key, for a key of the real exchange, and gives them to `onSubmit` as its second
   * argument. They are dropped from memory whatever the answer was: a password is not kept for another try and a code is good once.
   */
  readonly requireProof?: boolean;
  /**
   * Does what the form is for with the typed values. Resolves when it worked; rejects with the API's error otherwise, and the form then
   * keeps what was typed for another try (the key, not the proof).
   */
  readonly onSubmit: (
    values: AccountFormValues,
    proof: RealMoneyProofInput | undefined,
  ) => Promise<void>;
  /** Says when the form starts sending and when it is done - and `false` when it goes away - so the page can hold what would leave it. */
  readonly onBusyChange?: ((busy: boolean) => void) | undefined;
}

/**
 * The sub-account and its key (docs/design/trading.md, round 2): four fields, checked here for the obvious mistakes and by the API for
 * everything else. Starting a bot and moving one to another account both end in this form - what they do with it differs, and that is
 * the caller's. The key screen has no character and no sticker (money and risk): a mistake is under its field (an icon, words and a
 * thick edge) and the focus goes to the first bad field. While it sends the fields are read-only and the button `aria-disabled`, never
 * `disabled`. The secret is dropped from memory once the caller has it.
 */
export const AccountKeyForm = ({
  submitLabel,
  initial = EMPTY,
  requireRisk = false,
  requireProof = false,
  onSubmit,
  onBusyChange,
}: AccountKeyFormProps) => {
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  const [values, setValues] = useState<AccountFormValues>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [riskTicked, setRiskTicked] = useState(false);
  const [riskError, setRiskError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const proof = useRealMoneyProof();

  useEffect(() => {
    onBusyChange?.(submitting);
    return () => onBusyChange?.(false);
  }, [submitting, onBusyChange]);

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const showFailure = (error: unknown) => {
    // The password and the code are the person's own fields: their refusal is said under them, not on top of the form.
    if (requireProof && proof.showFailure(error)) return;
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
    const proofGiven = requireProof ? proof.check() : undefined;
    const proofMissing = requireProof && proofGiven === undefined;
    if (hasErrors(nextErrors) || riskMissing || proofMissing) {
      setErrors(nextErrors);
      setRiskError(riskMissing ? 'יש לאשר את גילוי הסיכונים כדי להתחיל' : undefined);
      focusFirstInvalid();
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(
        {
          label: values.label.trim(),
          subAccountRef: values.subAccountRef.trim(),
          apiKey: values.apiKey,
          apiSecret: values.apiSecret,
        },
        proofGiven,
      );
    } catch (error) {
      proof.clear();
      if (!redirectOnUnverified(error)) {
        showFailure(error);
        focusFirstInvalid();
      }
      setSubmitting(false);
      return;
    }

    // Done. The secret is no longer needed here: drop it, and the password and the code with it.
    proof.clear();
    setValues(EMPTY);
    setSubmitting(false);
  };

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={handleSubmit}
      className="flex flex-col gap-(--sp-field)"
    >
      {formError !== null && <Alert tone="error">{formError}</Alert>}

      <Input
        label="שם התת-חשבון"
        name="label"
        placeholder='לדוגמה: "חשבון בוט BTC"'
        hint="כך הוא יופיע ברשימת הבוטים שלכם."
        value={values.label}
        onChange={update('label')}
        error={errors.label}
        readOnly={submitting}
      />
      {/* A note of the person's own: what is typed is kept, and nothing is decided from it (the exchange's own id, read with the key, is what
          identifies the sub-account). It is not the exchange's id, and the words say so. `dir="auto"` because it may be Hebrew or an address. */}
      <Input
        label="השם של התת-חשבון בבורסה"
        name="subAccountRef"
        dir="auto"
        hint="הערה לעצמכם, למשל השם שנתתם לתת-החשבון בבורסה. האתר מזהה את התת-חשבון לפי המפתח ולא לפי מה שכתוב כאן."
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
        {...API_KEY_FIELD_PROPS}
        value={values.apiKey}
        onChange={update('apiKey')}
        error={errors.apiKey}
        readOnly={submitting}
      />
      <Input
        label="סוד API"
        type="password"
        name="apiSecret"
        {...API_SECRET_FIELD_PROPS}
        value={values.apiSecret}
        onChange={update('apiSecret')}
        error={errors.apiSecret}
        readOnly={submitting}
      />

      {requireProof && <RealMoneyProofFields proof={proof} readOnly={submitting} />}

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

      <Button type="submit" loading={submitting} className="w-full">
        {submitLabel}
      </Button>
    </form>
  );
};
