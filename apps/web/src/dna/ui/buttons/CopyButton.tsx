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

  const copy = () => {
    clearTimeout(resetTimer.current);
    navigator.clipboard
      .writeText(value)
      .then(() => {
        setStatus('copied');
        announce('הועתק ללוח');
      })
      .catch(() => {
        setStatus('failed');
        announce('ההעתקה נכשלה');
      });
    resetTimer.current = setTimeout(() => setStatus('idle'), 2000);
  };

  return (
    <Button variant="outline" onClick={copy} className={className}>
      {status === 'copied' ? <CheckIcon /> : <CopyIcon />}
      {LABELS[status]}
    </Button>
  );
};
