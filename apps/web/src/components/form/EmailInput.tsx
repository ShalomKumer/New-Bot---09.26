import { useId, useRef, useState } from 'react';
import type { FocusEvent } from 'react';
import { suggestEmail } from '../../lib/emailSuggestion.js';
import { Input, type InputProps } from '../ui/Input.js';
import { TextButton } from '../ui/TextButton.js';

export interface EmailInputProps extends Omit<InputProps, 'type' | 'onBlur'> {
  /** The parent owns the value: this puts the suggested address in it. */
  readonly onAcceptSuggestion: (address: string) => void;
}

/**
 * An email field that asks "did you mean gmail.com?" when the person leaves it with an address a keystroke
 * or two from a well-known provider's. Advice only: it never blocks the form, and "no, it is right" is
 * remembered for that address. The suggestion belongs to the address it was made for - once the person types
 * again it is gone, and it is announced politely (a status region that is always in the page) when it appears.
 */
export const EmailInput = ({
  onAcceptSuggestion,
  value,
  'aria-describedby': describedBy,
  ...rest
}: EmailInputProps) => {
  const suggestionId = useId();
  const box = useRef<HTMLDivElement>(null);
  const typed = typeof value === 'string' ? value : '';
  const [checked, setChecked] = useState<{ readonly of: string; readonly suggestion: string }>();
  const [refused, setRefused] = useState<string>();

  const shown =
    checked !== undefined && checked.of === typed && refused !== typed
      ? checked.suggestion
      : undefined;

  const check = (_event: FocusEvent<HTMLInputElement>) => {
    const suggestion = suggestEmail(typed);
    setChecked(suggestion === undefined ? undefined : { of: typed, suggestion });
  };

  /** The button that was pressed goes away with the suggestion: the focus goes back to the field. */
  const backToField = () => box.current?.querySelector('input')?.focus();

  const describedIds = [shown !== undefined ? suggestionId : undefined, describedBy]
    .filter((id) => id !== undefined)
    .join(' ');

  return (
    <div ref={box} className="flex flex-col">
      <Input
        {...rest}
        type="email"
        value={value}
        onBlur={check}
        aria-describedby={describedIds === '' ? undefined : describedIds}
      />
      <div role="status">
        {shown !== undefined && (
          <div
            id={suggestionId}
            className="mt-1.5 flex flex-wrap items-center gap-x-2 text-sm text-ink-muted"
          >
            <span>
              התכוונתם ל-
              <bdi dir="ltr" className="font-medium text-ink">
                {shown}
              </bdi>
              ?
            </span>
            <span className="flex items-center">
              <TextButton
                onClick={() => {
                  onAcceptSuggestion(shown);
                  backToField();
                }}
              >
                כן, להחליף
              </TextButton>
              <TextButton
                onClick={() => {
                  setRefused(typed);
                  backToField();
                }}
              >
                לא, הכתובת נכונה
              </TextButton>
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
