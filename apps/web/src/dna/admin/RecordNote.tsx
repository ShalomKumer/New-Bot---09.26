import type { ComponentType, ReactNode } from 'react';
import { ShieldIcon } from '../icons/icons.js';
import type { IconProps } from '../icons/Icon.js';

export interface RecordNoteProps {
  /** The shield by default: what the operator is told about the record that every look leaves. */
  readonly icon?: ComponentType<IconProps>;
  readonly children: ReactNode;
}

/**
 * A quiet line with an icon under the search or the filter of an operator's screen, which says that looking is recorded and what is not
 * (docs/design/admin.md, round 1 and rule 6). Plain text, not an alert: it tells and does not interrupt.
 */
export const RecordNote = ({ icon: Icon = ShieldIcon, children }: RecordNoteProps) => (
  <p className="flex items-start gap-2.5 text-small text-muted">
    <Icon className="mt-0.5" />
    <span>{children}</span>
  </p>
);
