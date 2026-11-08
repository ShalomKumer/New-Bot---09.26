import type { ReactNode } from 'react';

type Tone = 'error' | 'success' | 'info';

export interface AlertProps {
  readonly tone: Tone;
  /**
   * For an alert placed inside a live region the page already has (so its text is announced when
   * it appears): no role of its own, instead of announcing twice.
   */
  readonly silent?: boolean;
  readonly children: ReactNode;
}

// The tone lives in the tinted background and border; the text stays `ink`. A tone's own color
// on its 10% tint is only 3.9-4.5:1 in the light theme, below AA - see docs/design.md.
const tones: Record<Tone, string> = {
  error: 'border-down/30 bg-down/10 text-ink',
  success: 'border-up/30 bg-up/10 text-ink',
  info: 'border-accent/30 bg-accent/10 text-ink',
};

/** Errors interrupt (`alert`); good news and information are announced politely (`status`). */
export const Alert = ({ tone, silent = false, children }: AlertProps) => (
  <div
    role={silent ? undefined : tone === 'error' ? 'alert' : 'status'}
    className={`rounded-xl border px-4 py-3 text-sm ${tones[tone]}`}
  >
    {children}
  </div>
);
