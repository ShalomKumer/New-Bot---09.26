import { useRef } from 'react';
import type { ChangeEventHandler } from 'react';
import { TWO_FACTOR_TEXT } from '../../lib/twoFactorField.js';
import { TextButton } from '../ui/buttons/TextButton.js';
import { Input } from '../ui/fields/Input.js';

export interface TwoFactorCodeInputProps {
  readonly value: string;
  readonly onChange: ChangeEventHandler<HTMLInputElement>;
  readonly error?: string | undefined;
  readonly hint?: string | undefined;
  readonly readOnly?: boolean;
  readonly autoFocus?: boolean;
  readonly label?: string;
  /** True while the field takes a backup code instead of the app's six digits. */
  readonly backup?: boolean;
  /**
   * Gives the field its "no phone? backup code" switch. Leave it out where a backup code means nothing (the first code of a
   * setup). The caller clears the field and its error when it fires.
   */
  readonly onBackupChange?: (backup: boolean) => void;
}

// The six digits are large and spaced, tabular and left to right, so they read as a code (docs/design/auth.md, page 2). A backup code
// is letters and a hyphen: large, but not spaced out.
const DIGITS = 'text-lead font-medium tabular-nums tracking-[0.3em]';
const BACKUP = 'text-lead font-medium tracking-[0.08em]';

/**
 * The second factor: the six digits from the authenticator app - or, after the switch, one of the ten backup codes. One wide field, not
 * six boxes: a single input keeps the browser's one-time-code autofill, paste and screen-reader reading all working. The number pad
 * comes from `inputMode`, not `type="number"` (which would drop leading zeros and add spinners). No `maxLength`: an app shows "123 456"
 * and a person may paste it with the space. Whatever it holds is a secret to Or, which shuts its eyes (by the field's name).
 */
export const TwoFactorCodeInput = ({
  label,
  backup = false,
  onBackupChange,
  hint,
  ...rest
}: TwoFactorCodeInputProps) => {
  const wrapper = useRef<HTMLDivElement>(null);

  const toggle = () => {
    onBackupChange?.(!backup);
    // The switch is a button that stays on screen: the person types next, so the field gets the focus.
    queueMicrotask(() => wrapper.current?.querySelector('input')?.focus());
  };

  return (
    <div ref={wrapper} className="flex flex-col gap-1">
      <Input
        label={backup ? TWO_FACTOR_TEXT.backupLabel : (label ?? TWO_FACTOR_TEXT.appLabel)}
        name="twoFactorCode"
        type="text"
        inputMode={backup ? 'text' : 'numeric'}
        autoComplete={backup ? 'off' : 'one-time-code'}
        dir="ltr"
        spellCheck={false}
        autoCapitalize="none"
        inputClassName={backup ? BACKUP : DIGITS}
        hint={backup ? TWO_FACTOR_TEXT.backupHint : hint}
        {...rest}
      />
      {onBackupChange !== undefined && (
        <TextButton onClick={toggle} className="-ms-3 self-start">
          {backup ? TWO_FACTOR_TEXT.toApp : TWO_FACTOR_TEXT.toBackup}
        </TextButton>
      )}
    </div>
  );
};
