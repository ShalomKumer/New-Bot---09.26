import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { UserIcon } from '../../dna/icons/icons.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { SettingsCard } from '../../dna/ui/surfaces/SettingsCard.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { validateDisplayName } from '../../lib/validation/displayName.js';
import { ACTION, ACTIONS, FIELD_WIDTH } from './accountStyles.js';
import { EmailRow } from './EmailRow.js';

export interface ProfileSectionProps {
  /** False for an account that signs in with Google only: it cannot change its address without a password. */
  readonly hasPassword: boolean;
  /** The address a change is waiting on, from the account summary. */
  readonly pendingEmail: string | null;
}

/** The address (changed through a link to the new one) and the name, which can be renamed in place. */
export const ProfileSection = ({ hasPassword, pendingEmail }: ProfileSectionProps) => {
  const { user, updateDisplayName } = useAuth();
  const announce = useAnnounce();
  const valueId = useId();

  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  // Closing the field removes the control that has focus: put it back on the button that opened
  // it, instead of letting it fall to the top of the page.
  const trigger = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) trigger.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  if (user === null) return null;

  const start = () => {
    setValue(user.displayName);
    setError(undefined);
    setEditing(true);
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;

    const problem = validateDisplayName(value);
    if (problem !== undefined) {
      setError(problem);
      focusFirstInvalid();
      return;
    }

    setSaving(true);
    try {
      await updateDisplayName(value.trim());
      setEditing(false);
      announce('השם נשמר');
    } catch (failure) {
      setError(
        invalidFieldsOf(failure).has('displayName')
          ? 'השם חייב להכיל 2 עד 80 תווים'
          : describeError(failure),
      );
      focusFirstInvalid();
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsCard title="פרטים" icon={<UserIcon className="text-brand" />}>
      <dl className="flex flex-col gap-5">
        <EmailRow hasPassword={hasPassword} pendingEmail={pendingEmail} />

        <div className="flex flex-col gap-1">
          <dt className="text-small text-muted">שם</dt>
          <dd>
            {editing ? (
              <form ref={formRef} noValidate onSubmit={save} className="flex flex-col gap-4">
                <div className={FIELD_WIDTH}>
                  <Input
                    label="שם חדש"
                    name="displayName"
                    autoComplete="name"
                    value={value}
                    onChange={(event) => {
                      setValue(event.target.value);
                      setError(undefined);
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== 'Escape' || saving) return;
                      event.preventDefault();
                      setEditing(false);
                    }}
                    error={error}
                    readOnly={saving}
                    autoFocus
                  />
                </div>
                <div className={ACTIONS}>
                  <Button type="submit" variant="outline" loading={saving} className={ACTION}>
                    שמירה
                  </Button>
                  <Button
                    variant="outline"
                    disabled={saving}
                    onClick={() => setEditing(false)}
                    className={ACTION}
                  >
                    ביטול
                  </Button>
                </div>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-4">
                <span id={valueId} className="min-w-0 break-words text-body">
                  {user.displayName}
                </span>
                <TextButton ref={trigger} aria-describedby={valueId} onClick={start}>
                  שינוי שם
                </TextButton>
              </div>
            )}
          </dd>
        </div>
      </dl>
    </SettingsCard>
  );
};
