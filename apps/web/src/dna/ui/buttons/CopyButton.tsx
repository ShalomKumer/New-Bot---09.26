import { useEffect, useRef, useState } from 'react';
import { useAnnounce } from '../../../contexts/AnnouncerContext.js';
import { CheckIcon, CopyIcon } from '../../icons/icons.js';
import { Button } from './Button.js';

export interface CopyButtonProps {
  readonly value: string;
  readonly className?: string;
  /**
   * What is copied, when a page has more than one copy button ("הסוד", "ההודעה"): it becomes part of the button's name for a
   * screen reader ("העתקה: הסוד"), which still starts with the visible word, so the name contains the label (WCAG 2.5.3).
   */
  readonly subject?: string;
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
export const CopyButton = ({ value, className = '', subject }: CopyButtonProps) => {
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
      () => settle('copied', subject === undefined ? 'הועתק ללוח' : `הועתק ללוח: ${subject}`),
      () => settle('failed', subject === undefined ? 'ההעתקה נכשלה' : `ההעתקה נכשלה: ${subject}`),
    );
  };

  return (
    <Button
      variant="outline"
      onClick={copy}
      className={className}
      {...(subject !== undefined ? { 'aria-label': `${LABELS[status]}: ${subject}` } : {})}
    >
      {status === 'copied' ? <CheckIcon /> : <CopyIcon />}
      {LABELS[status]}
    </Button>
  );
};
