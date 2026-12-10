import { useId, useState } from 'react';
import type { ChangeEvent, FormEvent, KeyboardEvent } from 'react';
import type { ReplaceConnectionKeyInput } from '../../api/botsClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { API_KEY_FIELD_PROPS, API_SECRET_FIELD_PROPS } from '../../lib/keyFieldProps.js';
import { validateApiKey, validateApiSecret } from '../../trading/accountValidation.js';
import { RealMoneyProofFields } from '../../trading/realMoney/RealMoneyProofFields.js';
import { useRealMoneyProof } from '../../trading/realMoney/useRealMoneyProof.js';

type Field = 'apiKey' | 'apiSecret';
type Values = Record<Field, string>;
type Errors = Partial<Record<Field, string | undefined>>;

const SERVER_FIELD_MESSAGES: Readonly<Record<Field, string>> = {
  apiKey: 'מפתח ה-API אינו תקין',
  apiSecret: 'סוד ה-API אינו תקין',
};

export interface ReplaceKeyFormProps {
  /** What the sub-account is called, so the form says which one the key is for. */
  readonly accountLabel: string;
  /** For a bot of the real exchange: adds the password and the code under the key, and sends them with it, in the same request. */
  readonly requireProof?: boolean;
  /** Sends the key. Resolves when it was stored; rejects with the API's error otherwise. */
  readonly onReplace: (input: ReplaceConnectionKeyInput) => Promise<void>;
  readonly onCancel: () => void;
}

/**
 * A new key for the sub-account a bot already runs on (docs/design/trading.md, round 3), opened inside the bot's card as a grey area - a
 * form, not a confirmation, so not a dialog. The API checks the key with the exchange and refuses one that can withdraw or that belongs to
 * another sub-account; a refusal leaves the old key in place, and the form keeps what was typed for another try. The one filled button of
 * the card is not here: "החלפת מפתח" is an outline. The caller closes the form on success, which drops the secret from memory.
 */
export const ReplaceKeyForm = ({
  accountLabel,
  requireProof = false,
  onReplace,
  onCancel,
}: ReplaceKeyFormProps) => {
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();
  const titleId = useId();
  const hintId = useId();
  const [values, setValues] = useState<Values>({ apiKey: '', apiSecret: '' });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const proof = useRealMoneyProof();

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const showFailure = (error: unknown) => {
    // The password and the code are the person's own fields: their refusal is said under them, not on top of the form.
    if (requireProof && proof.showFailure(error)) return;
    const invalid = invalidFieldsOf(error);
    const next: Errors = {};
    if (invalid.has('apiKey')) next.apiKey = SERVER_FIELD_MESSAGES.apiKey;
    if (invalid.has('apiSecret')) next.apiSecret = SERVER_FIELD_MESSAGES.apiSecret;
    if (next.apiKey !== undefined || next.apiSecret !== undefined) {
      setErrors(next);
      return;
    }
    setFormError(describeError(error));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(null);

    const nextErrors: Errors = {
      apiKey: validateApiKey(values.apiKey),
      apiSecret: validateApiSecret(values.apiSecret),
    };
    const proofGiven = requireProof ? proof.check() : undefined;
    if (
      nextErrors.apiKey !== undefined ||
      nextErrors.apiSecret !== undefined ||
      (requireProof && proofGiven === undefined)
    ) {
      setErrors(nextErrors);
      focusFirstInvalid();
      return;
    }

    setSubmitting(true);
    try {
      await onReplace({ apiKey: values.apiKey, apiSecret: values.apiSecret, ...proofGiven });
    } catch (error) {
      // A password does not stay for another try, and a code is good once: both go, whatever the answer was.
      proof.clear();
      if (!redirectOnUnverified(error)) {
        showFailure(error);
        focusFirstInvalid();
      }
      setSubmitting(false);
    }
    // On success the caller unmounts this form: nothing to reset here, and no state to set on a
    // component that is gone.
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== 'Escape' || submitting) return;
    event.preventDefault();
    onCancel();
  };

  return (
    <form
      ref={formRef}
      noValidate
      aria-labelledby={titleId}
      onSubmit={handleSubmit}
      onKeyDown={handleKeyDown}
      className="flex flex-col gap-(--sp-field) rounded-alert bg-surface-2 p-4"
    >
      <div className="flex flex-col gap-1">
        <p id={titleId} className="text-label font-semibold">
          החלפת מפתח לתת-החשבון &quot;{accountLabel}&quot;
        </p>
        <p id={hintId} className="text-small text-muted">
          הזינו מפתח חדש של אותו תת-חשבון, ללא הרשאת משיכה. המפתח הישן יישאר תקף בבורסה עד שתמחקו
          אותו שם.
        </p>
      </div>

      {formError !== null && <Alert tone="error">{formError}</Alert>}

      <Input
        label="מפתח API חדש"
        name="apiKey"
        dir="ltr"
        {...API_KEY_FIELD_PROPS}
        // Focus lands here: the rules for the key are read with it, after any error.
        aria-describedby={hintId}
        value={values.apiKey}
        onChange={update('apiKey')}
        error={errors.apiKey}
        readOnly={submitting}
        autoFocus
      />
      <Input
        label="סוד API חדש"
        type="password"
        name="apiSecret"
        {...API_SECRET_FIELD_PROPS}
        value={values.apiSecret}
        onChange={update('apiSecret')}
        error={errors.apiSecret}
        readOnly={submitting}
      />
      {requireProof && <RealMoneyProofFields proof={proof} readOnly={submitting} />}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="outline" loading={submitting}>
          החלפת מפתח
        </Button>
        <TextButton aria-disabled={submitting || undefined} onClick={onCancel}>
          ביטול
        </TextButton>
      </div>
    </form>
  );
};
