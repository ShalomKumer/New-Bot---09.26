import { useEffect, useRef, useState } from 'react';
import { useAnnounce } from '../../../contexts/AnnouncerContext.js';
import { CheckIcon, CopyIcon } from '../../icons/icons.js';
import { Button } from './Button.js';

export interface CopyButtonProps {
  readonly value: string;
  readonly className?: string;
}

type Status = 'idle' | 'copied' | 'failed';

const LABELS: Record<Status, string> = {
  idle: 'העתקה',
  copied: 'הועתק',
  failed: 'ההעתקה נכשלה',
};

/**
 * Puts `value` on the clipboard and says so, also to a screen reader (the label changes under the focus, which is not spoken); when
 * the browser refuses, it says that instead. An outline button with the copy icon (docs/design/account.md, round 3: the backup codes).
 */
export const CopyButton = ({ value, className = '' }: CopyButtonProps) => {
  const announce = useAnnounce();
  const [status, setStatus] = useState<Status>('idle');
  const resetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(resetTimer.current), []);

  /** Shows and says the outcome, and goes back to the first word two seconds after the answer (a slow answer is not wiped at once). */
  const settle = (next: Status, message: string) => {
    clearTimeout(resetTimer.current);
    setStatus(next);
    announce(message);
    resetTimer.current = setTimeout(() => setStatus('idle'), 2000);
  };

  const copy = () => {
    navigator.clipboard.writeText(value).then(
      () => settle('copied', 'הועתק ללוח'),
      () => settle('failed', 'ההעתקה נכשלה'),
    );
  };

  return (
    <Button variant="outline" onClick={copy} className={className}>
      {status === 'copied' ? <CheckIcon /> : <CopyIcon />}
      {LABELS[status]}
    </Button>
  );
};
