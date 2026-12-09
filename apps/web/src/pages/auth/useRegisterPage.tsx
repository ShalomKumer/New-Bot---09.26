import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, isClaimSent } from '../../api/authClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { inlineLinkClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { focusPageHeading } from '../../lib/focusPageHeading.js';
import { useBotCheck } from '../../lib/botCheck/useBotCheck.js';
import { useCooldown } from '../../hooks/useCooldown.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { shownAccountVersions } from '../../legal/documents.js';
import {
  EMPTY,
  LEGAL_ERROR,
  SERVER_FIELD_MESSAGES,
  validate,
  hasErrors,
  type Field,
  type Values,
  type Errors,
} from './registerForm.js';

/** Mirrors the API's cooldown between two address-claim mails to the same address. */
export const ADDRESS_CLAIM_COOLDOWN_SECONDS = 60;

/**
 * The state of the registration form: its values and checks, the request, and what follows - the
 * notice for an address held by an account that never verified it, with its cooldown, or the way
 * on to verifying the address.
 */
export const useRegisterPage = () => {
  const { register } = useAuth();
  const announce = useAnnounce();
  const navigate = useNavigate();
  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [agreed, setAgreed] = useState(false);
  const [legalError, setLegalError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<ReactNode>(null);
  const [submitting, setSubmitting] = useState(false);
  /** The address a claim link went to: it is held by an account that never verified it. */
  const [claimSentTo, setClaimSentTo] = useState<string | undefined>(undefined);
  /** The person came back from the notice to the form: it opens at once, with what was typed. */
  const [backToForm, setBackToForm] = useState(false);
  /** How many times something went wrong, and how many times the email form was opened: Or plays its sink and its hop for them. */
  const [failures, setFailures] = useState(0);
  const [opened, setOpened] = useState(0);
  const { remaining, counting, start } = useCooldown();
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();
  /** The check that keeps bots out of the form (docs/bot-check.md): its widget is drawn in the form and in the notice, wherever the button is. */
  const botCheck = useBotCheck('register');

  // The form is replaced by the notice: hand the focus to the page, not to nowhere.
  useEffect(() => {
    if (claimSentTo !== undefined) focusPageHeading();
  }, [claimSentTo]);

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const showFailure = (error: unknown) => {
    setFailures((count) => count + 1);
    const invalid = invalidFieldsOf(error);
    if (invalid.size > 0) {
      const next: Errors = {};
      for (const field of ['displayName', 'email', 'password'] as const) {
        if (invalid.has(field)) next[field] = SERVER_FIELD_MESSAGES[field];
      }
      setErrors(next);
      if (hasErrors(next)) return;
    }

    if (error instanceof ApiError && error.code === 'EMAIL_TAKEN') {
      setFormError(
        <>
          {describeError(error)}.{' '}
          <Link to="/login" className={inlineLinkClassName}>
            להתחברות
          </Link>
        </>,
      );
      return;
    }

    setFormError(describeError(error));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(null);

    const nextErrors = validate(values);
    const missingLegal = !agreed;
    if (hasErrors(nextErrors) || missingLegal) {
      setFailures((count) => count + 1);
      setErrors(nextErrors);
      setLegalError(missingLegal ? LEGAL_ERROR : undefined);
      focusFirstInvalid();
      return;
    }

    await send();
  };

  /** Registers with what is in the form; a held address is answered with a link instead of an account. */
  const send = async () => {
    setFormError(null);
    setSubmitting(true);
    try {
      const result = await botCheck.withProof((proof) =>
        register(
          {
            displayName: values.displayName.trim(),
            email: values.email.trim(),
            password: values.password,
            // The versions on this screen, which the box above was ticked for.
            legal: shownAccountVersions(),
          },
          proof,
        ),
      );
      if (isClaimSent(result)) {
        const address = values.email.trim();
        setClaimSentTo(address);
        start(ADDRESS_CLAIM_COOLDOWN_SECONDS);
        announce(`הכתובת ${address} רשומה בחשבון שלא אומת. שלחנו אליה קישור לפתיחת חשבון`);
        setSubmitting(false);
        return;
      }
      navigate('/verify-email', { replace: true });
    } catch (error) {
      setSubmitting(false);
      // A new link asked for from the notice: the form is not on the page, so only a message can say what went wrong.
      if (claimSentTo !== undefined) {
        setFailures((count) => count + 1);
        setFormError(describeError(error));
        return;
      }
      showFailure(error);
      focusFirstInvalid();
    }
  };

  return {
    values,
    setValues,
    errors,
    setErrors,
    agreed,
    setAgreed,
    legalError,
    setLegalError,
    formError,
    submitting,
    claimSentTo,
    setClaimSentTo,
    backToForm,
    setBackToForm,
    remaining,
    counting,
    failures,
    opened,
    formOpened: () => setOpened((count) => count + 1),
    formRef,
    botCheck,
    update,
    handleSubmit,
    send,
  };
};
