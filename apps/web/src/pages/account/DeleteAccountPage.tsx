import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ApiError } from '../../api/authClient.js';
import { describeError } from '../../api/messages.js';
import { accountPath } from '../../account/tabs.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { TrashIcon } from '../../dna/icons/icons.js';
import { CardPage } from '../../dna/shell/CardPage.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { buttonClassName, textActionClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { SeriousNote } from '../../dna/ui/feedback/SeriousNote.js';
import { Checkbox } from '../../dna/ui/fields/Checkbox.js';
import { focusPageHeading } from '../../lib/focusPageHeading.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';

type Outcome =
  /** The link is in hand and nothing was asked yet: the account is deleted only when the box is ticked and the button pressed. */
  | { readonly status: 'ready' }
  | { readonly status: 'working' }
  /** `retryable`: the answer says nothing about the link (no connection, a server error), so it may still work. */
  | { readonly status: 'failed'; readonly message: string; readonly retryable: boolean }
  /** The address has no token: nothing here can work. */
  | { readonly status: 'missing' };

const MISSING_MESSAGE =
  'הקישור חסר או שגוי. פתחו אותו שוב מהאימייל, או בקשו קישור חדש מעמוד החשבון';

/**
 * A refusal of the request itself - the link is spent or dead, malformed, the account cannot use it -
 * will answer the same way again. Only what says nothing about the link (no connection, a server
 * error, "too many requests") is worth another try.
 */
const isFinal = (error: unknown): boolean =>
  error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 429;

/**
 * The page the emailed link opens: it only works for the account that asked for it, so a visitor is
 * sent to sign in first and brought back with the token in the address (like the email-change link).
 * The token leaves the address bar as soon as it is read. Nothing is deleted until the box is ticked
 * and the button pressed - a link opened by a mail scanner or a preview deletes nothing.
 */
export const DeleteAccountPage = () => {
  const { confirmAccountDeletion } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  // Captured once: the token leaves the address bar as soon as it is read.
  const [token] = useState(() => searchParams.get('token'));
  const [outcome, setOutcome] = useState<Outcome>(
    token === null ? { status: 'missing' } : { status: 'ready' },
  );
  const firstStatus = useRef(outcome.status);
  const [understood, setUnderstood] = useState(false);
  const [boxError, setBoxError] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (token !== null) setSearchParams({}, { replace: true });
  }, [token, setSearchParams]);

  // The outcome replaces what was there: hand the focus to the page, not to nowhere. (Not on load.)
  useEffect(() => {
    if (outcome.status !== 'working' && outcome.status !== firstStatus.current) focusPageHeading();
  }, [outcome.status]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (token === null || outcome.status === 'working') return;
    if (!understood) {
      setBoxError('יש לאשר שהמחיקה סופית כדי להמשיך');
      focusFirstInvalid();
      return;
    }
    setOutcome({ status: 'working' });
    confirmAccountDeletion(token)
      .then(() =>
        // The account is gone. The page it moves to is outside the sign-in guard and ends the session
        // in the browser; leaving this one first is what keeps the guard from sending the person to sign in.
        navigate('/account-deleted', { replace: true, state: { deleted: true } }),
      )
      .catch((error: unknown) =>
        setOutcome({ status: 'failed', message: describeError(error), retryable: !isFinal(error) }),
      );
  };

  const retryable = outcome.status === 'failed' && outcome.retryable;
  const working = outcome.status === 'working';

  return (
    <CardPage title="אישור מחיקת החשבון">
      {outcome.status === 'missing' && <Alert tone="error">{MISSING_MESSAGE}</Alert>}
      {outcome.status === 'failed' && <Alert tone="error">{outcome.message}</Alert>}

      {(outcome.status === 'ready' || working || retryable) && (
        <>
          <p>זה הצעד האחרון. אחרי האישור החשבון נמחק, ואי אפשר לשחזר אותו:</p>
          <ul role="list" className="flex list-disc flex-col gap-2 ps-6">
            <li>הבוטים שלכם נמחקים יחד עם מפתחות ה-API ששמרנו עבורם, וההתחברות לחשבון נסגרת.</li>
            <li>הפרטים האישיים, ההתחברויות והקישורים שנשלחו אליכם נמחקים.</li>
            <li>יומן האבטחה וראיות ההסכמה נשמרים, כפי שכתוב במדיניות הפרטיות.</li>
          </ul>
          {/* What touches money is in the serious zone's mark (rule 3 of docs/design/account.md). */}
          <SeriousNote>
            <p>
              האתר לא סוגר פוזיציות פתוחות ולא מבטל מפתחות בבורסה. אם נשארה פוזיציה, היא נשארת
              פתוחה, והמפתח ימשיך לעבוד שם עד שתמחקו אותו בבורסה.
            </p>
          </SeriousNote>
          <form
            ref={formRef}
            noValidate
            onSubmit={submit}
            className="flex flex-col gap-(--sp-field)"
          >
            <Checkbox
              label="הבנתי שהמחיקה סופית ואי אפשר לשחזר את החשבון"
              checked={understood}
              onChange={(event) => {
                setUnderstood(event.target.checked);
                setBoxError(undefined);
              }}
              error={boxError}
              locked={working}
            />
            {/* The one filled button of the screen, and the red one: it deletes. A retry keeps its word, "נסו שוב". */}
            <Button type="submit" variant="danger" loading={working} className="w-full">
              {!working && <TrashIcon />}
              {outcome.status === 'failed' ? 'נסו שוב' : 'מחיקת החשבון לצמיתות'}
            </Button>
            {/* The way back is a text link: before the press there is nothing to undo, and nothing was asked. Once the request is out it
                cannot be taken back, so no "cancel" is offered then. */}
            {!working && (
              <Link to={accountPath('data')} className={textActionClassName('link', 'self-center')}>
                ביטול
              </Link>
            )}
          </form>
        </>
      )}

      {outcome.status !== 'ready' && outcome.status !== 'working' && !retryable && (
        <Link to={accountPath('data')} className={buttonClassName('primary', 'w-full')}>
          לחשבון שלי
        </Link>
      )}
    </CardPage>
  );
};
