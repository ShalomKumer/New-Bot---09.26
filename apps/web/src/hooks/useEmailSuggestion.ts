import { useId, useState } from 'react';
import { suggestEmail } from '../lib/emailSuggestion.js';

/**
 * The "did you mean gmail.com?" of an email field, when the person leaves it with an address a keystroke or two from a well-known
 * provider's. Advice only: it never blocks the form, and "no, it is right" is remembered for that address. The suggestion belongs to
 * the address it was made for - once the person types again it is gone. `typed` is what the field holds now; call `check` when the
 * person leaves the field and `refuse` for "no, the address is right".
 */
export const useEmailSuggestion = (typed: string) => {
  const suggestionId = useId();
  const [checked, setChecked] = useState<{ readonly of: string; readonly suggestion: string }>();
  const [refused, setRefused] = useState<string>();

  const shown =
    checked !== undefined && checked.of === typed && refused !== typed
      ? checked.suggestion
      : undefined;

  const check = () => {
    const suggestion = suggestEmail(typed);
    setChecked(suggestion === undefined ? undefined : { of: typed, suggestion });
  };
  const refuse = () => setRefused(typed);

  return { shown, suggestionId, check, refuse };
};
