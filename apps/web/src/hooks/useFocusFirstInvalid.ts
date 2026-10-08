import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * For a form that shows its mistakes next to the fields: after a failed attempt, call
 * `focusFirstInvalid()` in the same handler that sets the errors, and focus moves to the first field
 * marked `aria-invalid` (`Input` and `Textarea` mark it). A keyboard user lands on what to fix and a
 * screen reader reads its message, instead of searching the form for it. Attach `formRef` to the
 * `<form>`. When no field is invalid (the failure is a message on top), focus stays where it was.
 */
export const useFocusFirstInvalid = () => {
  const formRef = useRef<HTMLFormElement>(null);
  const [attempt, setAttempt] = useState(0);

  // The errors are state: focusing has to wait for the render that puts `aria-invalid` on the field.
  useEffect(() => {
    if (attempt === 0) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempt]);

  const focusFirstInvalid = useCallback(() => setAttempt((current) => current + 1), []);

  return { formRef, focusFirstInvalid };
};
