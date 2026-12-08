import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { symbolRefusalOf } from './symbolRefusal.js';
import {
  EMPTY,
  SERVER_FIELD_MESSAGES,
  validate,
  hasErrors,
  type Field,
  type Values,
  type Errors,
} from './strategyCreateForm.js';

/**
 * The state of the form that creates a strategy: its values, its checks, the request, and the
 * webhook secret that comes back once.
 */
export const useStrategyCreatePage = () => {
  const client = useBotsClient();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState<{ id: string; key: string; webhookSecret: string } | null>(
    null,
  );

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { value } = event.target;
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  /** The select hands over the value itself, not an event. */
  const setTimeframe = (value: string) => {
    setValues((current) => ({ ...current, timeframe: value }));
    setErrors((current) => ({ ...current, timeframe: undefined }));
  };

  const showFailure = (error: unknown) => {
    const symbolRefusal = symbolRefusalOf(error);
    if (symbolRefusal !== undefined) {
      setErrors({ symbol: symbolRefusal });
      return;
    }
    const invalid = invalidFieldsOf(error);
    if (invalid.size > 0) {
      const next: Errors = {};
      for (const field of Object.keys(EMPTY) as Field[]) {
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
    if (hasErrors(nextErrors)) {
      setErrors(nextErrors);
      focusFirstInvalid();
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const { bot, webhookSecret } = await client.admin.createBot({
        key: values.key.trim(),
        name: values.name.trim(),
        symbol: values.symbol.trim(),
        timeframe: values.timeframe.trim(),
        ...(values.shortDescription.trim() !== ''
          ? { shortDescription: values.shortDescription.trim() }
          : {}),
        ...(values.description.trim() !== '' ? { description: values.description.trim() } : {}),
      });
      setCreated({ id: bot.id, key: bot.key, webhookSecret });
    } catch (error) {
      if (redirectOnUnverified(error)) return;
      showFailure(error);
      focusFirstInvalid();
    } finally {
      setSubmitting(false);
    }
  };

  return {
    formRef,
    values,
    errors,
    formError,
    submitting,
    created,
    update,
    setTimeframe,
    handleSubmit,
  };
};
