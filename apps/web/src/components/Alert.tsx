import type { ReactNode } from 'react';

type Tone = 'error' | 'success' | 'info';

export interface AlertProps {
  readonly tone: Tone;
  readonly children: ReactNode;
}

// Tinted background/border on the same locked token as the text - see docs/design.md.
const tones: Record<Tone, string> = {
  error: 'border-down/30 bg-down/10 text-down',
  success: 'border-up/30 bg-up/10 text-up',
  info: 'border-accent/30 bg-accent/10 text-accent',
};

/** Errors interrupt (`alert`); good news and information are announced politely (`status`). */
export const Alert = ({ tone, children }: AlertProps) => (
  <div
    role={tone === 'error' ? 'alert' : 'status'}
    className={`rounded-xl border px-4 py-3 text-sm ${tones[tone]}`}
  >
    {children}
  </div>
);
