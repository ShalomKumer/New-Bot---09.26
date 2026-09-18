import type { ReactNode } from 'react';

type Tone = 'error' | 'success' | 'info';

export interface AlertProps {
  readonly tone: Tone;
  readonly children: ReactNode;
}

const tones: Record<Tone, string> = {
  error:
    'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200',
  success:
    'border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950 dark:text-green-200',
  info: 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-200',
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
