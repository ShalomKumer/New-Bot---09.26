import { useEffect, useRef, useState } from 'react';

export interface CopyButtonProps {
  readonly value: string;
}

type Status = 'idle' | 'copied' | 'failed';

export const CopyButton = ({ value }: CopyButtonProps) => {
  const [status, setStatus] = useState<Status>('idle');
  const resetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(resetTimer.current), []);

  const handleClick = () => {
    clearTimeout(resetTimer.current);
    navigator.clipboard
      .writeText(value)
      .then(() => setStatus('copied'))
      .catch(() => setStatus('failed'));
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
