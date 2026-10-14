import type { ReactNode } from 'react';

export type BadgeTone = 'neutral' | 'good' | 'attention' | 'bad';

const TONES: Readonly<Record<BadgeTone, string>> = {
  neutral: 'bg-surface-secondary text-ink-muted',
  good: 'bg-up/10 text-ink',
  attention: 'bg-accent/10 text-ink',
  bad: 'bg-down/10 text-ink',
};

/** A short flag on a row. The words carry the meaning; the tone only helps the eye. */
export const Badge = ({
  tone = 'neutral',
  children,
}: {
  readonly tone?: BadgeTone;
  readonly children: ReactNode;
}) => (
  <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${TONES[tone]}`}>
    {children}
  </span>
);
