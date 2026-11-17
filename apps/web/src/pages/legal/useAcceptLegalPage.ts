import { useState } from 'react';
import type { FormEvent } from 'react';
import { describeError } from '../../api/messages.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { shownAccountVersions } from '../../legal/documents.js';

/**
 * What the acceptance page does: the one box, the message when it is not ticked, and the send. Accepting makes `user.legalPending`
 * empty, which is what carries the person on (the page redirects); a failure is said in Hebrew by its code, and the tick stays.
 */
export const useAcceptLegalPage = () => {
  const { user, acceptLegal } = useAuth();
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  /** The box was ticked or cleared: a message about it is out of date. */
  const handleTick = (checked: boolean) => {
    setAgreed(checked);
    setError(undefined);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(null);

    if (!agreed) {
      setError('יש לאשר כדי להמשיך');
      focusFirstInvalid();
      return;
    }

    setSubmitting(true);
    try {
      // The versions on screen, both of them even when one was pending: the evidence names exactly what the person saw.
      await acceptLegal(shownAccountVersions());
    } catch (failure) {
      setSubmitting(false);
      setFormError(describeError(failure));
    }
  };

  return { user, formRef, agreed, error, formError, submitting, handleTick, handleSubmit };
};
