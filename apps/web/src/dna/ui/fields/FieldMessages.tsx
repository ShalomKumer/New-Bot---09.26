import type { ReactNode } from 'react';
import { AlertCircleIcon } from '../../icons/icons.js';

/**
 * What is wrong with a field: an icon and words under it (never colour alone; the thick red edge is the field's own). The
 * control points at it with `aria-describedby`, so it is read with the field, and it comes in without the spring's overshoot.
 */
export const FieldError = ({
  id,
  children,
}: {
  readonly id: string;
  readonly children: ReactNode;
}) => (
  <p id={id} className="error-in flex items-start gap-1.5 text-small font-medium text-down">
    <AlertCircleIcon className="mt-0.5" />
    <span>{children}</span>
  </p>
);

/** A line of help under a field (a minimum length, a format), read with the field. */
export const FieldHint = ({
  id,
  children,
}: {
  readonly id: string;
  readonly children: ReactNode;
}) => (
  <p id={id} className="text-small text-muted">
    {children}
  </p>
);
