import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError } from '../../api/authClient.js';
import { describeError } from '../../api/messages.js';
import { accountPath } from '../../account/tabs.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { CardPage } from '../../dna/shell/CardPage.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { buttonClassName, textActionClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { focusPageHeading } from '../../lib/focusPageHeading.js';

type Outcome =
  /** The link is in hand and nothing was asked yet: the file is made when the person presses the button. */
  | { readonly status: 'ready' }
  | { readonly status: 'working' }
  | { readonly status: 'done' }
  /** `retryable`: the answer says nothing about the link itself (no connection, a server error), so it may still work. */
  | { readonly status: 'failed'; readonly message: string; readonly retryable: boolean }
  /** The address has no token: nothing here can work. */
  | { readonly status: 'missing' };

/** The server made the file and spent the link; only the browser could not keep it. Nothing to ask for again. */
const SAVE_FAILED_MESSAGE =
  'הקובץ נוצר, אבל הדפדפן לא הצליח לשמור אותו. אפשר ללחוץ שוב לשמירה, בלי קישור חדש';
const MISSING_MESSAGE =
  'הקישור חסר או שגוי. פתחו אותו שוב מהאימייל, או בקשו קישור חדש מעמוד החשבון';

/**
 * A refusal of the request itself - the link is spent or dead, malformed, or the account cannot use
 * it - will answer the same way again. Only what says nothing about the link (no connection, a
 * server error, "too many requests") is worth another try.
 */
const isFinal = (error: unknown): boolean =>
  error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 429;

/** Hands the text to the browser as a file. Nothing is uploaded and nothing stays in the page. */
const saveAsFile = (text: string, name: string): void => {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
};

/** The name of the downloaded file, with today's date in it. */
const fileName = (): string => `my-data-${new Date().toISOString().slice(0, 10)}.json`;

/**
 * The page the emailed link opens: the link only works for the account that asked for it, so a
 * visitor is sent to sign in first and brought back with the token in the address (like the
 * email-change link). The token is taken out of the address bar as soon as it is read and kept in
 * the page's memory. It is redeemed only when the button is pressed - a link opened by a mail
 * scanner or a preview spends nothing, and the person decides when the file is made.
 */
export const DataExportPage = () => {
  const { downloadDataExport } = useAuth();
  const announce = useAnnounce();
  const [searchParams, setSearchParams] = useSearchParams();

  // Captured once: the token leaves the address bar as soon as it is read.
  const [token] = useState(() => searchParams.get('token'));
  const [outcome, setOutcome] = useState<Outcome>(
    token === null ? { status: 'missing' } : { status: 'ready' },
  );
  const firstStatus = useRef(outcome.status);
  // The file, from the moment the link is spent until the browser has saved it: if saving fails the
  // link cannot be used again, so a second try saves what is already here. It never leaves the page.
  const madeFile = useRef<string | null>(null);

  useEffect(() => {
    if (token !== null) setSearchParams({}, { replace: true });
  }, [token, setSearchParams]);

  // The outcome replaces what was there: hand the focus to the page, not to nowhere. (Not on load.)
  useEffect(() => {
    if (outcome.status !== 'working' && outcome.status !== firstStatus.current) focusPageHeading();
  }, [outcome.status]);

  const download = () => {
    if (token === null || outcome.status === 'working') return;
    setOutcome({ status: 'working' });
    const made = madeFile.current;
    (made !== null
      ? Promise.resolve(made)
      : downloadDataExport(token).then((text) => {
          madeFile.current = text;
          return text;
        })
    )
      .then((text) => {
        saveAsFile(text, fileName());
        madeFile.current = null;
        setOutcome({ status: 'done' });
        announce('הקובץ ירד למחשב');
      })
      .catch((error: unknown) =>
        setOutcome(
          madeFile.current !== null
            ? { status: 'failed', message: SAVE_FAILED_MESSAGE, retryable: true }
            : { status: 'failed', message: describeError(error), retryable: !isFinal(error) },
        ),
      );
  };

  const retryable = outcome.status === 'failed' && outcome.retryable;

  return (
    <CardPage title="הורדת המידע שלי">
      {outcome.status === 'missing' && <Alert tone="error">{MISSING_MESSAGE}</Alert>}
      {outcome.status === 'failed' && <Alert tone="error">{outcome.message}</Alert>}
      {outcome.status === 'done' && (
        <Alert tone="success" silent>
          הקובץ ירד למחשב. אם לא רואים אותו, בדקו את תיקיית ההורדות. הקישור נוצל: כדי להוריד שוב,
          בקשו קישור חדש מעמוד החשבון.
        </Alert>
      )}

      {(outcome.status === 'ready' || outcome.status === 'working') && (
        <>
          <p>
            זה עותק של המידע האישי ששמור על החשבון שלכם באתר, כקובץ JSON. הוא לא כולל סיסמאות,
            מפתחות API או סודות.
          </p>
          {/* The sentence the person must not miss has a note of its own (docs/design/account.md, round 4). */}
          <Alert tone="info" silent>
            הקישור פועל פעם אחת: הקובץ נוצר ברגע שתלחצו, ולא נשמר אצלנו.
          </Alert>
          <Button onClick={download} loading={outcome.status === 'working'} className="w-full">
            הורדת הקובץ
          </Button>
        </>
      )}

      {retryable && (
        <Button onClick={download} className="w-full">
          נסו שוב
        </Button>
      )}
      {outcome.status !== 'ready' && outcome.status !== 'working' && (
        <Link
          to={accountPath('data')}
          className={
            retryable
              ? textActionClassName('link', 'self-center')
              : buttonClassName('primary', 'w-full')
          }
        >
          לחשבון שלי
        </Link>
      )}
    </CardPage>
  );
};
