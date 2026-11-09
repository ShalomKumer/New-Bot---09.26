import { useEffect, useRef, useState } from 'react';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';

export interface CopyButtonProps {
  readonly value: string;
}

type Status = 'idle' | 'copied' | 'failed';

/** Puts `value` on the clipboard and says so, also to a screen reader; when the browser refuses, it says that instead. */
export const CopyButton = ({ value }: CopyButtonProps) => {
  const announce = useAnnounce();
  const [status, setStatus] = useState<Status>('idle');
  const resetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(resetTimer.current), []);

  const handleClick = () => {
    clearTimeout(resetTimer.current);
    navigator.clipboard
      .writeText(value)
      .then(() => {
        setStatus('copied');
        // The button's own label changes, but a screen reader does not speak a change under focus.
        announce('הועתק ללוח');
      })
      .catch(() => {
        setStatus('failed');
        announce('ההעתקה נכשלה');
      });
    resetTimer.current = setTimeout(() => setStatus('idle'), 2000);
  };

  const label = { idle: 'העתקה', copied: 'הועתק', failed: 'ההעתקה נכשלה' }[status];

  return (
    <button
      type="button"
      onClick={handleClick}
      className="h-9 shrink-0 rounded-full border border-line px-4 text-sm font-medium transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      {label}
    </button>
  );
};
