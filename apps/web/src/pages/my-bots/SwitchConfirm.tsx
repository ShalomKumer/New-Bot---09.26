import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { EXCHANGE_NAMES } from '@app/shared';
import type { ConnectionAccount } from '../../api/botsClient.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { buttonClassName, textActionClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { SeriousNote } from '../../dna/ui/feedback/SeriousNote.js';
import { useFocusOnMount } from '../../hooks/useFocusOnMount.js';
import { RealMoneyProofFields } from '../../trading/realMoney/RealMoneyProofFields.js';
import type { RealMoneyProofState } from '../../trading/realMoney/useRealMoneyProof.js';

/** The exchange and the name the person gave the sub-account: how the site names it everywhere. */
type AccountName = Pick<ConnectionAccount, 'exchange' | 'label'>;

/** An account in words: the exchange and the name of the sub-account. */
const nameOf = ({ exchange, label }: AccountName) => `${EXCHANGE_NAMES[exchange]} · ${label}`;

/** Why the move did not happen. A signal in progress is not an error: it just needs a moment. */
export interface SwitchFailure {
  readonly message: string;
  readonly waitingForSignal: boolean;
}

export interface SwitchConfirmProps {
  readonly from: AccountName;
  readonly to: AccountName;
  readonly submitting: boolean;
  readonly failure: SwitchFailure | null;
  /** Given for a bot of the real exchange: the password and the code are typed here, under the three points, and travel with the move. */
  readonly proof?: RealMoneyProofState;
  readonly onConfirm: () => void;
  readonly onBack: () => void;
}

/**
 * The last look before anything is written (docs/design/trading.md, round 3): the key has been checked with the exchange, nothing has
 * been saved. The current account and the new one are two lines, one under the other, and what the move does NOT do - because that
 * part is the person's to handle - is the three points of the serious zone, in the site's own sentences. The orange is "אישור והחלפה",
 * "חזרה לעריכה" is an outline and "ביטול וחזרה לבוטים" a text link that is gone while it sends, because leaving in the middle of a write
 * would hide its result. The heading is the flow's own.
 */
export const SwitchConfirm = ({
  from,
  to,
  submitting,
  failure,
  proof,
  onConfirm,
  onBack,
}: SwitchConfirmProps) => {
  const root = useRef<HTMLDivElement>(null);
  // When the answer is "wait" or "no", the next thing to do is to press the button again: put the person back on it. (`Button` keeps
  // its own focus while busy, but a browser that does not focus a button on click - Safari - would leave a mouse user's focus on the page.)
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (failure !== null && !submitting) confirmRef.current?.focus();
  }, [failure, submitting]);

  // A refusal of the password or of the code, or one that was never typed: the focus goes to the field that needs fixing, as in every form.
  const proofErrors = `${proof?.errors.currentPassword ?? ''}|${proof?.errors.twoFactorCode ?? ''}`;
  useEffect(() => {
    if (proofErrors === '|') return;
    root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [proofErrors]);

  return (
    <div ref={root} className="flex max-w-lg flex-col gap-(--sp-stack)">
      <p className="text-muted">המפתח נבדק מול הבורסה ואושר. שום דבר עדיין לא נשמר.</p>

      <dl className="flex flex-col gap-3 rounded-alert border border-line bg-surface-2 p-4">
        <div>
          <dt className="text-small text-muted">חשבון נוכחי</dt>
          <dd className="font-semibold">{nameOf(from)}</dd>
        </div>
        <div>
          <dt className="text-small text-muted">חשבון חדש</dt>
          <dd className="font-semibold">{nameOf(to)}</dd>
        </div>
      </dl>

      <SeriousNote>
        <ul role="list" className="flex list-disc flex-col gap-2 ps-4">
          <li>
            <strong className="font-semibold">הבוט עובר לחשבון החדש.</strong> מרגע האישור הוא שולח
            פקודות רק אליו. החשבון הנוכחי לא יקבל מהבוט פקודות, והמפתח שלו יימחק מהאתר.
          </li>
          <li>
            <strong className="font-semibold">הכסף והפוזיציה לא עוברים לבד.</strong> הבוט סוחר
            ב-100% מהיתרה בחשבון החדש: אם הוא מחזיק כרגע מטבע, העבירו אותו לחשבון החדש; אם לא,
            העבירו אליו דולרים.
          </li>
          <li>
            <strong className="font-semibold">המפתח הישן עדיין תקף בבורסה</strong> עד שתמחקו אותו
            שם. מצב הבוט (פעיל או כבוי) לא ישתנה.
          </li>
        </ul>
      </SeriousNote>

      {proof !== undefined && <RealMoneyProofFields proof={proof} readOnly={submitting} />}

      {failure !== null &&
        (failure.waitingForSignal ? (
          <Alert tone="info">
            <p className="font-semibold">הבוט באמצע פעולה</p>
            <p>{failure.message}</p>
          </Alert>
        ) : (
          <Alert tone="error">{failure.message}</Alert>
        ))}

      <div className="flex flex-wrap items-center gap-3">
        <Button ref={confirmRef} onClick={onConfirm} loading={submitting}>
          אישור והחלפה
        </Button>
        <Button variant="outline" onClick={onBack} disabled={submitting}>
          חזרה לעריכה
        </Button>
        {!submitting && (
          <Link to="/bots" className={textActionClassName('link')}>
            ביטול וחזרה לבוטים
          </Link>
        )}
      </div>
    </div>
  );
};

/** After the move: where the bot is now, and the one thing left for the person to do - the one orange button, back to the bots. */
export const SwitchDone = ({ account }: { readonly account: ConnectionAccount }) => {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();

  return (
    <div className="flex max-w-lg flex-col gap-(--sp-stack)">
      <h2 ref={headingRef} tabIndex={-1} className="text-section font-semibold outline-none">
        החשבון הוחלף
      </h2>
      <Alert tone="success">
        הבוט מחובר עכשיו ל-{nameOf(account)}. מצב הבוט (פעיל או כבוי) לא השתנה.
      </Alert>
      <SeriousNote>
        המפתח הישן נמחק מהאתר, אבל הוא עדיין תקף בבורסה - מחקו אותו שם. פוזיציה פתוחה וכסף שנשארו
        בחשבון הישן הם באחריותכם.
      </SeriousNote>
      <div>
        <Link to="/bots" className={buttonClassName('primary')}>
          חזרה לבוטים
        </Link>
      </div>
    </div>
  );
};
