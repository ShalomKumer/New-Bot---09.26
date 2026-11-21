import type { ComponentType, ReactNode } from 'react';
import type { IconProps } from '../icons/Icon.js';

/** A line of what the writer must know, under the field: an icon and a sentence in the quiet colour (the shield for the support's fixed line, the info mark for the rest). */
export const ReplyNote = ({
  icon: Icon,
  children,
}: {
  readonly icon: ComponentType<IconProps>;
  readonly children: ReactNode;
}) => (
  <p className="flex items-start gap-2.5 text-small text-muted">
    <Icon className="mt-0.5" />
    <span>{children}</span>
  </p>
);
