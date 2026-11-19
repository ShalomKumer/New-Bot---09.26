import { useEffect, useId, useRef } from 'react';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { CodesGrid } from '../../dna/account/CodesGrid.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { CopyButton } from '../../dna/ui/buttons/CopyButton.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { ACTION, ACTIONS } from './accountStyles.js';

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
 * The ten backup codes, shown ONCE (the API keeps only their hashes; rule 8 of docs/design/account.md). Copy and download are here
 * because a code nobody saved is worth nothing; the way out is one button, "I saved them", the orange one of a guided flow that is open.
 */
export const BackupCodesPanel = ({ codes, onDone }: BackupCodesPanelProps) => {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const announce = useAnnounce();
  useEffect(() => {
    const element = heading.current;
    if (element === null) return;
    // The panel is in a tab that is not on show when the person went elsewhere while the codes were made: a hidden element cannot take
    // the focus, so a screen reader is told that they are ready, and where.
    if (element.closest('[hidden]') !== null) {
      announce('קודי הגיבוי מוכנים, בלשונית "אבטחה"');
      return;
    }
    element.focus();
  }, [announce]);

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
        className="text-lead font-semibold outline-none"
      >
        קודי הגיבוי שלכם
      </h3>
      <Alert tone="info">
        שמרו אותם עכשיו במקום בטוח, למשל במנהל סיסמאות. הם מוצגים פעם אחת בלבד, וכל קוד עובד פעם
        אחת. הם מחליפים את האפליקציה אם הטלפון אבד.
      </Alert>

      <CodesGrid codes={codes} labelledBy={headingId} />

      <div className={ACTIONS}>
        <CopyButton value={codes.join('\n')} className={ACTION} />
        <Button variant="outline" onClick={download} className={ACTION}>
          הורדה כקובץ
        </Button>
      </div>

      <Button onClick={onDone} className={`${ACTION} self-start`}>
        שמרתי אותם
      </Button>
    </div>
  );
};
