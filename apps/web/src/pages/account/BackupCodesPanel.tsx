import { useEffect, useId, useRef } from 'react';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { CopyButton } from '../../components/ui/CopyButton.js';

export interface BackupCodesPanelProps {
  readonly codes: readonly string[];
  /** The person says they kept them. Until then the panel stays: they are never shown again. */
  readonly onDone: () => void;
}

const FILE_NAME = 'backup-codes.txt';

/** The file the person keeps: the codes, one per line, and what they are for. No account name or address. */
export const backupCodesFile = (codes: readonly string[]): string =>
  ['Automatic Trading - backup codes', 'Each code works once.', '', ...codes, ''].join('\n');

/**
 * The ten backup codes, shown ONCE (the API keeps only their hashes). Copy and download are here
 * because a code nobody saved is worth nothing; the way out is one button, "I saved them".
 */
export const BackupCodesPanel = ({ codes, onDone }: BackupCodesPanelProps) => {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([backupCodesFile(codes)], { type: 'text/plain;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = FILE_NAME;
    link.click();
    // Not at once: some browsers start the download after the click returns.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div role="group" aria-labelledby={headingId} className="flex flex-col gap-5">
      <h3
        id={headingId}
        ref={heading}
        tabIndex={-1}
        className="text-base font-semibold tracking-tight outline-none"
      >
        קודי הגיבוי שלכם
      </h3>
      <Alert tone="info">
        שמרו אותם עכשיו במקום בטוח, למשל במנהל סיסמאות. הם מוצגים פעם אחת בלבד, וכל קוד עובד פעם
        אחת. הם מחליפים את האפליקציה אם הטלפון אבד.
      </Alert>

      <ul
        role="list"
        aria-labelledby={headingId}
        dir="ltr"
        className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-xl border border-line px-4 py-3 font-mono text-sm"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>

      <div className="flex items-center gap-3">
        <CopyButton value={codes.join('\n')} />
        <button
          type="button"
          onClick={download}
          className="h-9 shrink-0 rounded-full border border-line px-4 text-sm font-medium transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          הורדה כקובץ
        </button>
      </div>

      <Button onClick={onDone} className="w-full">
        שמרתי אותם
      </Button>
    </div>
  );
};
