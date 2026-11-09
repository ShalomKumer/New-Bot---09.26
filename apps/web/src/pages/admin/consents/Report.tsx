import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ACCOUNT_LEGAL_DOCUMENTS } from '@app/shared';
import type { AdminConsentsReport } from '../../../api/adminConsentsClient.js';
import { Alert } from '../../../components/ui/Alert.js';
import { Badge } from '../../../components/ui/Badge.js';
import { Fact } from '../../../components/ui/Fact.js';
import { Section } from '../../../components/ui/Section.js';
import { documentLabel } from '../users/display.js';
import { Version, Count } from './ReportBits.js';
import { DocumentSection } from './DocumentSection.js';
import { BotCounts } from './BotCounts.js';

// The one action of the card: a 44px target, like the text buttons.
const LINK =
  'inline-flex min-h-11 items-center rounded-full text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent';

/**
 * The whole report: the accounts, a section for each document, the bots by the risk disclosure
 * and the evidence check.
 */
export const Report = ({ report }: { readonly report: AdminConsentsReport }) => {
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
