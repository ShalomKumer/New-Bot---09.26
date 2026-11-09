import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ACCOUNT_LEGAL_DOCUMENTS } from '@app/shared';
import type {
  AdminBotRiskCounts,
  AdminConsentsReport,
  AdminDocumentCounts,
} from '../../../api/adminConsentsClient.js';
import { describeError } from '../../../api/messages.js';
import { Alert } from '../../../components/ui/Alert.js';
import { Badge } from '../../../components/ui/Badge.js';
import { Button } from '../../../components/ui/Button.js';
import { Fact } from '../../../components/ui/Fact.js';
import { Layout } from '../../../components/layout/Layout.js';
import { LoadingState } from '../../../components/ui/LoadingState.js';
import { Moment } from '../../../components/ui/Moment.js';
import { Section } from '../../../components/ui/Section.js';
import { useAdminConsentsClient } from '../../../contexts/AdminConsentsClientContext.js';
import { useAnnounce } from '../../../contexts/AnnouncerContext.js';
import { useRedirectOnEmailNotVerified } from '../../../hooks/useRedirectOnEmailNotVerified.js';
import { documentLabel } from '../users/display.js';
import { accountsCount, share } from './display.js';

type Load =
  | {
      readonly state: 'loaded';
      readonly run: number;
      readonly report: AdminConsentsReport;
      readonly at: string;
    }
  | { readonly state: 'failed'; readonly run: number; readonly message: string };

// The one action of the card: a 44px target, like the text buttons.
const LINK =
  'inline-flex min-h-11 items-center rounded-full text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent';

/** A version is the date a text took effect; it is written the way the log and the person's page write it. */
const Version = ({ version }: { readonly version: string }) => <bdi dir="ltr">{version}</bdi>;

const Count = ({ part, total }: { readonly part: number; readonly total: number }) => (
  <>
    {part} <span className="text-ink-muted">({share(part, total)})</span>
  </>
);

const DocumentSection = ({
  document,
  version,
  counts,
  total,
}: {
  readonly document: (typeof ACCOUNT_LEGAL_DOCUMENTS)[number];
  readonly version: string;
  readonly counts: AdminDocumentCounts;
  readonly total: number;
}) => (
  <Section title={documentLabel(document)}>
    <p className="text-sm text-ink-muted">
      הגרסה בתוקף: <Version version={version} />
    </p>
    <dl className="flex flex-col gap-3">
      <Fact term="אישרו את הגרסה בתוקף">
        <Count part={counts.accepted} total={total} />
      </Fact>
      <Fact term="אישרו גרסה אחרת">
        <Count part={counts.older} total={total} />
      </Fact>
      <Fact term="לא אישרו אף פעם">
        <Count part={counts.never} total={total} />
      </Fact>
    </dl>
    {counts.versions.length > 0 && (
      <>
        <h3 className="text-sm font-medium">לפי גרסה</h3>
        <ul role="list" className="flex flex-col gap-1.5">
          {counts.versions.map((row) => (
            <li key={row.version} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                גרסה <Version version={row.version} />
              </span>
              <span className="text-ink-muted">{accountsCount(row.count)}</span>
              {row.version === version && <Badge tone="good">בתוקף</Badge>}
            </li>
          ))}
        </ul>
      </>
    )}
  </Section>
);

const BotCounts = ({ counts }: { readonly counts: AdminBotRiskCounts }) => (
  <dl className="flex flex-col gap-3">
    <Fact term="בוטים">{counts.total}</Fact>
    <Fact term="באישור הגרסה בתוקף">
      <Count part={counts.current} total={counts.total} />
    </Fact>
    <Fact term="באישור גרסה אחרת">
      <Count part={counts.older} total={counts.total} />
    </Fact>
    <Fact term="בלי אישור רשום">
      <Count part={counts.none} total={counts.total} />
    </Fact>
  </dl>
);

const Report = ({ report }: { readonly report: AdminConsentsReport }) => {
  const { accounts, current, documents, bots, evidence } = report;
  const heading = (text: string): ReactNode => <h3 className="text-sm font-medium">{text}</h3>;
  return (
    <>
      <Section title="חשבונות">
        <dl className="flex flex-col gap-3">
          <Fact term="סך הכול">{accounts.total}</Fact>
          <Fact term="פתוחים לשימוש">
            <Count part={accounts.open} total={accounts.total} />
          </Fact>
          <Fact term="סגורים עד שיאשרו">
            <Count part={accounts.closed} total={accounts.total} />
          </Fact>
        </dl>
        {accounts.closed > 0 ? (
          <p className="text-sm font-medium">
            <Link to="/admin/users?legal=pending" className={LINK}>
              מי לא אישר
            </Link>
          </p>
        ) : (
          <p className="text-sm text-ink-muted">כל החשבונות אישרו את המסמכים בתוקף.</p>
        )}
        <p className="text-sm text-ink-muted">
          חשבון שנמצא באמצע מחיקה לא נספר. חשבון שלא אימת את האימייל נספר, כי המוצר סגור גם בפניו.
        </p>
      </Section>

      {ACCOUNT_LEGAL_DOCUMENTS.map((document) => (
        <DocumentSection
          key={document}
          document={document}
          version={current[document]}
          counts={documents[document]}
          total={accounts.total}
        />
      ))}

      <Section title={documentLabel('risk')}>
        <p className="text-sm text-ink-muted">
          הגרסה בתוקף: <Version version={current.risk} />. הגילוי נשאל בכל הפעלת בוט.
        </p>
        {heading('כל הבוטים')}
        <BotCounts counts={bots.all} />
        {heading('מתוכם פעילים עכשיו')}
        <BotCounts counts={bots.running} />
        <p className="text-sm text-ink-muted">
          הדוח רק סופר. בוט שכבר רץ לא נעצר ולא נשאל שוב כשהנוסח משתנה; מה לעשות בו היא שאלה לעורך
          הדין.
        </p>
      </Section>

      <Section title="בדיקת ראיות">
        {evidence.accountsWithoutProof === 0 ? (
          <p className="flex flex-wrap items-center gap-2">
            <Badge tone="good">תקין</Badge>
            <span>לכל חשבון שמסומן כמי שאישר יש שורת הסכמה תואמת.</span>
          </p>
        ) : (
          <Alert tone="error">
            {evidence.accountsWithoutProof === 1
              ? 'חשבון אחד מסומן כמי שאישר ואין לו שורת הסכמה תואמת.'
              : `${String(evidence.accountsWithoutProof)} חשבונות מסומנים כמי שאישרו ואין להם שורת הסכמה תואמת.`}{' '}
            זה לא אמור לקרות, ויש לבדוק. הבדיקה מתוארת ב-<bdi dir="ltr">docs/legal.md</bdi>.
          </Alert>
        )}
      </Section>
    </>
  );
};

export const AdminConsentsPage = () => {
  const client = useAdminConsentsClient();
  const announce = useAnnounce();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const [run, setRun] = useState(0);
  const [load, setLoad] = useState<Load | null>(null);

  useEffect(() => {
    let cancelled = false;
    client
      .getReport()
      .then((report) => {
        if (cancelled) return;
        setLoad({ state: 'loaded', run, report, at: new Date().toISOString() });
        announce(run === 0 ? 'הדוח נטען' : 'הדוח התעדכן');
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoad({ state: 'failed', run, message: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [client, run, announce, redirectOnUnverified]);

  // An answer for an earlier look is not shown while a newer one is out (the spinner is).
  const current = load !== null && load.run === run ? load : null;

  return (
    <Layout title="הסכמות" maxWidth="lg">
      <p className="text-ink-muted">
        כמה חשבונות אישרו את המסמכים בתוקף, ומי עוד לא. כל צפייה בדוח נרשמת ביומן האבטחה.
      </p>

      {current === null && <LoadingState />}

      {current?.state === 'failed' && <Alert tone="error">{current.message}</Alert>}

      {current?.state === 'loaded' && (
        <>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-muted">
            <span>
              נכון ל-
              <Moment iso={current.at} />
            </span>
          </p>
          <Report report={current.report} />
        </>
      )}

      {/* Mounted from the first answer on, and busy while a look is out: pressing it must not take the
          button from under a keyboard user's focus. */}
      {load !== null && (
        <div className="flex justify-center">
          <Button
            variant="secondary"
            loading={current === null}
            onClick={() => setRun((now) => now + 1)}
          >
            רענון
          </Button>
        </div>
      )}
    </Layout>
  );
};
