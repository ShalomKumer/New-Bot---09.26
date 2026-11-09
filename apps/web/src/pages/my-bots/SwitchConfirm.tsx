import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { EXCHANGE_NAMES } from '@app/shared';
import type { ConnectionAccount } from '../../api/botsClient.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { useFocusOnMount } from '../../hooks/useFocusOnMount.js';

/** The exchange and the name the user gave the sub-account: how the site names it everywhere. */
type AccountName = Pick<ConnectionAccount, 'exchange' | 'label'>;

/** An account in words: the exchange and the name of the sub-account. */
const nameOf = ({ exchange, label }: AccountName) => `${EXCHANGE_NAMES[exchange]} · ${label}`;

const HEADING = 'text-xl font-semibold tracking-tight outline-none';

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
  readonly onConfirm: () => void;
  readonly onBack: () => void;
}

/**
 * The last look before anything is written: the key has been checked with the exchange, nothing
 * has been saved. Says what the move does NOT do, because that part is the user's to handle.
 */
export const SwitchConfirm = ({
  from,
  to,
  submitting,
  failure,
  onConfirm,
  onBack,
}: SwitchConfirmProps) => {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();

  // When the answer is "wait" or "no", the next thing to do is to press the button again: put the
  // user back on it. (`Button` keeps its own focus while busy, but a browser that does not focus a
  // button on click - Safari - would leave a mouse user's focus on the page.)
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (failure !== null && !submitting) confirmRef.current?.focus();
  }, [failure, submitting]);

  return (
    <div className="flex max-w-lg flex-col gap-5">
      <h2 ref={headingRef} tabIndex={-1} className={HEADING}>
        אישור החלפת חשבון
      </h2>
      <p className="text-ink-muted">המפתח נבדק מול הבורסה ואושר. שום דבר עדיין לא נשמר.</p>

      <dl className="flex flex-col gap-3 rounded-xl border border-line p-4">
        <div>
          <dt className="text-sm text-ink-muted">חשבון נוכחי</dt>
          <dd className="font-medium">{nameOf(from)}</dd>
        </div>
        <div>
          <dt className="text-sm text-ink-muted">חשבון חדש</dt>
          <dd className="font-medium">{nameOf(to)}</dd>
        </div>
      </dl>

      <ul role="list" className="flex list-disc flex-col gap-2 ps-5 text-sm">
        <li>
          <strong className="font-semibold">הבוט עובר לחשבון החדש.</strong> מרגע האישור הוא שולח
          פקודות רק אליו. החשבון הנוכחי לא יקבל מהבוט פקודות, והמפתח שלו יימחק מהאתר.
        </li>
        <li>
          <strong className="font-semibold">הכסף והפוזיציה לא עוברים לבד.</strong> הבוט סוחר ב-100%
          מהיתרה בחשבון החדש: אם הוא מחזיק כרגע מטבע, העבירו אותו לחשבון החדש; אם לא, העבירו אליו
          דולרים.
        </li>
        <li>
          <strong className="font-semibold">המפתח הישן עדיין תקף בבורסה</strong> עד שתמחקו אותו שם.
          מצב הבוט (פעיל או כבוי) לא ישתנה.
        </li>
      </ul>

      {failure !== null &&
        (failure.waitingForSignal ? (
          <Alert tone="info">
            <p className="font-medium">הבוט באמצע פעולה</p>
            <p>{failure.message}</p>
          </Alert>
        ) : (
          <Alert tone="error">{failure.message}</Alert>
        ))}

      <div className="flex flex-wrap items-center gap-3">
        <Button ref={confirmRef} onClick={onConfirm} loading={submitting}>
          אישור והחלפה
        </Button>
        <Button variant="secondary" onClick={onBack} disabled={submitting}>
          חזרה לעריכה
        </Button>
        {/* Leaving in the middle of a write would hide its result: the way out waits for it. */}
        {!submitting && (
          <Link
            to="/bots"
            className="inline-flex h-9 items-center rounded-full px-3 text-sm font-medium tracking-tight text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent"
          >
            ביטול וחזרה לבוטים
          </Link>
        )}
      </div>
    </div>
  );
};

/** After the move: where the bot is now, and the one thing left for the user to do. */
export const SwitchDone = ({ account }: { readonly account: ConnectionAccount }) => {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();

  return (
    <div className="flex max-w-lg flex-col gap-5">
      <h2 ref={headingRef} tabIndex={-1} className={HEADING}>
        החשבון הוחלף
      </h2>
      <Alert tone="success">
        הבוט מחובר עכשיו ל-{nameOf(account)}. מצב הבוט (פעיל או כבוי) לא השתנה.
      </Alert>
      <Alert tone="info">
        המפתח הישן נמחק מהאתר, אבל הוא עדיין תקף בבורסה - מחקו אותו שם. פוזיציה פתוחה וכסף שנשארו
        בחשבון הישן הם באחריותכם.
      </Alert>
      <div>
        <Link to="/bots" className="font-medium text-accent underline-offset-4 hover:underline">
          חזרה לבוטים
        </Link>
      </div>
    </div>
  );
};
