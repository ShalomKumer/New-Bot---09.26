import { useId } from 'react';

interface FieldAriaInput {
  readonly error?: string | undefined;
  readonly hint?: string | undefined;
  /** What the caller already points the field at; kept, after the error and the hint. */
  readonly describedBy?: string | undefined;
}

export interface FieldAria {
  /** The id of the control, which its label points at. */
  readonly id: string;
  readonly errorId: string;
  readonly hintId: string;
  /** An empty error is no error. */
  readonly hasError: boolean;
  readonly hasHint: boolean;
  /** The `aria-describedby` of the control: the error first, then the hint, then the caller's own; nothing when there is none. */
  readonly describedBy: string | undefined;
}

/**
 * The ids that tie a field to its label, its error and its hint. The error is read first, and the hint stays beside it: the
 * sign-in pages show both (docs/design/auth.md), where the old fields hid the hint once there was an error.
 */
export const useFieldAria = ({ error, hint, describedBy }: FieldAriaInput): FieldAria => {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const hasError = error !== undefined && error !== '';
  const hasHint = hint !== undefined && hint !== '';
  const ids = [hasError ? errorId : undefined, hasHint ? hintId : undefined, describedBy]
    .filter((value) => value !== undefined && value !== '')
    .join(' ');

  return { id, errorId, hintId, hasError, hasHint, describedBy: ids === '' ? undefined : ids };
};
