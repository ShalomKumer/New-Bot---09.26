import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { ApiError } from '../../api/http.js';
import { isBotCheckError } from '../../api/botCheckErrors.js';
import { describeError, SECRET_IN_MESSAGE } from '../../api/messages.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { CONTACT_SENT } from '../../contact/content.js';
import { useContactClient } from '../../contexts/ContactClientContext.js';
import { focusPageHeading } from '../../lib/focusPageHeading.js';
import { useBotCheck } from '../../lib/botCheck/useBotCheck.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { validateEmail } from '../../lib/validation/email.js';
import { isTopic, validateMessage, validateTopic } from './validation.js';

/** The limit per IP and the limit per account both answer 429, so the words do not say which, nor for how long. */
const TOO_MANY = 'נשלחו יותר מדי פניות בזמן קצר. אפשר לנסות שוב מאוחר יותר';
/** What follows the words of a failed bot check: a person with an account is never stopped by it, because their form has no check. */
const BOT_CHECK_WAY_AROUND = 'אם יש לכם חשבון, אפשר להתחבר ולכתוב משם.';
interface Errors {
  readonly email?: string | undefined;
  readonly topic?: string | undefined;
  readonly message?: string | undefined;
}

/**
 * The state of the contact form: its values and checks, the request as a visitor or as an
 * account, and what each answer of the API means for the form. `failed` and `failures` are what the
 * page tells Or: whether something is wrong now, and how many times it went wrong (so the movement
 * plays again for a second mistake).
 */
export const useContactPage = () => {
  const { user, loading } = useAuth();
  const client = useContactClient();
  const announce = useAnnounce();
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [failures, setFailures] = useState(0);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();
  /** The check that keeps bots out of a visitor's form (docs/bot-check.md). A signed-in account's form has none: its place is not drawn. */
  const botCheck = useBotCheck('contact');

  // The form is replaced by the confirmation: hand the focus to the page, not to nowhere.
  useEffect(() => {
    if (sent) focusPageHeading();
  }, [sent]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(undefined);

    const found: Errors = {
      ...(user === null ? { email: validateEmail(email) } : {}),
      topic: validateTopic(topic),
      message: validateMessage(message),
    };
    if (found.email !== undefined || found.topic !== undefined || found.message !== undefined) {
      setErrors(found);
      setFailures((count) => count + 1);
      focusFirstInvalid();
      return;
    }
    if (!isTopic(topic)) return;

    setSubmitting(true);
    try {
      const text = message.trim();
      if (user === null) {
        await botCheck.withProof((proof) =>
          client.sendAsVisitor({ email: email.trim(), topic, message: text }, proof),
        );
      } else await client.sendAsAccount({ topic, message: text });
      setSent(true);
      announce(CONTACT_SENT.announcement);
    } catch (error) {
      setFailures((count) => count + 1);
      const fields = invalidFieldsOf(error);
      if (fields.size > 0) {
        setErrors({
          ...(fields.has('email') ? { email: 'כתובת האימייל אינה תקינה' } : {}),
          ...(fields.has('topic') ? { topic: 'נא לבחור נושא' } : {}),
          ...(fields.has('message') ? { message: 'ההודעה אינה תקינה' } : {}),
        });
        focusFirstInvalid();
      } else if (error instanceof ApiError && error.code === 'CONTACT_LOOKS_LIKE_SECRET') {
        setErrors({ message: SECRET_IN_MESSAGE });
        focusFirstInvalid();
      } else if (error instanceof ApiError && error.status === 429) {
        setFormError(TOO_MANY);
      } else if (isBotCheckError(error)) {
        setFormError(`${describeError(error)}. ${BOT_CHECK_WAY_AROUND}`);
      } else {
        setFormError(describeError(error));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const clear = (field: keyof Errors) =>
    setErrors((current) => ({ ...current, [field]: undefined }));

  const failed =
    formError !== undefined || Object.values(errors).some((text) => text !== undefined);

  return {
    user,
    loading,
    email,
    setEmail,
    topic,
    setTopic,
    message,
    setMessage,
    errors,
    formError,
    submitting,
    sent,
    failed,
    failures,
    formRef,
    botCheck,
    handleSubmit,
    clear,
  };
};

/** What the form and its pieces read from the hook. */
export type ContactPageState = ReturnType<typeof useContactPage>;
