import type { ChangeEventHandler } from 'react';
import { Input } from './Input.js';

export interface TwoFactorCodeInputProps {
  readonly value: string;
  readonly onChange: ChangeEventHandler<HTMLInputElement>;
  readonly error?: string | undefined;
  readonly hint?: string | undefined;
  readonly readOnly?: boolean;
  readonly autoFocus?: boolean;
  readonly label?: string;
}

/**
 * The six digits from the authenticator app. One field, not six boxes: a single input keeps the
 * browser's one-time-code autofill, paste and screen-reader reading all working. The number pad
 * comes from `inputMode`, not `type="number"` (which would drop leading zeros and add spinners).
 * No `maxLength`: an app shows "123 456" and a person may paste it with the space.
 */
export const TwoFactorCodeInput = ({ label = 'קוד אימות', ...rest }: TwoFactorCodeInputProps) => (
  <Input
    label={label}
    name="twoFactorCode"
    type="text"
    inputMode="numeric"
    autoComplete="one-time-code"
    dir="ltr"
    spellCheck={false}
    autoCapitalize="none"
    {...rest}
  />
);
