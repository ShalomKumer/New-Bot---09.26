import { useRef } from 'react';
import { useEmailSuggestion } from '../../hooks/useEmailSuggestion.js';
import { TextButton } from '../ui/buttons/TextButton.js';
import { Input, type InputProps } from '../ui/fields/Input.js';

export interface EmailInputProps extends Omit<InputProps, 'type' | 'onBlur'> {
  /** The parent owns the value: this puts the suggested address in it. */
  readonly onAcceptSuggestion: (address: string) => void;
}

/**
 * An email field that asks "did you mean gmail.com?" when the person leaves it with an address a keystroke or two from a well-known
 * provider's. Advice only: it never blocks the form, and "no, it is right" is remembered for that address. The suggestion belongs to
 * the address it was made for - once the person types again it is gone - and it is announced politely (a status region that is always
 * in the page) when it appears. The address is left to right inside the Hebrew sentence.
 */
export const EmailInput = ({
  onAcceptSuggestion,
  value,
  'aria-describedby': describedBy,
  ...rest
}: EmailInputProps) => {
  const box = useRef<HTMLDivElement>(null);
  const typed = typeof value === 'string' ? value : '';
  const { shown, suggestionId, check, refuse } = useEmailSuggestion(typed);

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
            className="error-in mt-1.5 flex flex-wrap items-center gap-x-2 text-small text-muted"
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
                  refuse();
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
