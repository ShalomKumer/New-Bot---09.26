import { Link } from 'react-router';
import { ACCOUNT_LEGAL_DOCUMENTS } from '@app/shared';
import type { AdminConsentsReport } from '../../../api/adminConsentsClient.js';
import { NumberTile, Tiles } from '../../../dna/admin/NumberTile.js';
import { SectionCard } from '../../../dna/admin/SectionCard.js';
import { CircleCheckIcon } from '../../../dna/icons/icons.js';
import { buttonClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { Flag } from '../../../dna/ui/feedback/Flag.js';
import { useWideScreen } from '../../../hooks/useWideScreen.js';
import { documentLabel } from '../labels.js';
import { share } from './display.js';
import { Version } from './ReportBits.js';
import { DocumentCard } from './DocumentCard.js';
import { BotTiles } from './BotTiles.js';

/**
 * The whole report: the accounts, a card for each document, the bots by the risk disclosure and the evidence check
 * (docs/design/admin.md, "The consents report").
 */
export const Report = ({ report }: { readonly report: AdminConsentsReport }) => {
  const { accounts, current, documents, bots, evidence } = report;
  // The two documents side by side from the width that a list has its panel (the one place that knows it); the 720 px of the bots below is a
  // layout of its own, two groups of tiles, and no panel.
  const wide = useWideScreen();
  return (
    <>
      <SectionCard title="חשבונות">
        <Tiles>
          <NumberTile label="סך הכול" value={accounts.total} />
          <NumberTile
            label="פתוחים לשימוש"
            value={accounts.open}
            share={share(accounts.open, accounts.total)}
          />
          <NumberTile
            label="סגורים עד שיאשרו"
            value={accounts.closed}
            share={share(accounts.closed, accounts.total)}
          />
        </Tiles>
        {accounts.closed > 0 ? (
          <Link
            to="/admin/users?legal=pending"
            className={buttonClassName('outline', 'self-start')}
          >
            מי לא אישר
          </Link>
        ) : (
          <p className="text-small text-muted">כל החשבונות אישרו את המסמכים בתוקף.</p>
        )}
        <p className="text-small text-muted">
          חשבון שנמצא באמצע מחיקה לא נספר. חשבון שלא אימת את האימייל נספר, כי המוצר סגור גם בפניו.
        </p>
      </SectionCard>

      <div className={`grid gap-5 ${wide ? 'grid-cols-2 items-start' : 'grid-cols-1'}`}>
        {ACCOUNT_LEGAL_DOCUMENTS.map((document) => (
          <DocumentCard
            key={document}
            document={document}
            version={current[document]}
            counts={documents[document]}
            total={accounts.total}
          />
        ))}
      </div>

      <SectionCard title={documentLabel('risk')}>
        <p className="text-small text-muted">
          הגרסה בתוקף: <Version version={current.risk} />. הגילוי נשאל בכל הפעלת בוט.
        </p>
        <div className="grid grid-cols-1 gap-5.5 min-[720px]:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-3">
            <h3 className="text-label font-semibold">כל הבוטים</h3>
            <BotTiles counts={bots.all} />
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <h3 className="text-label font-semibold">מתוכם פעילים עכשיו</h3>
            <BotTiles counts={bots.running} />
          </div>
        </div>
        <p className="text-small text-muted">
          הדוח רק סופר. בוט שכבר רץ לא נעצר ולא נשאל שוב כשהנוסח משתנה; מה לעשות בו היא שאלה לעורך
          הדין.
        </p>
      </SectionCard>

      <SectionCard title="בדיקת ראיות">
        {evidence.accountsWithoutProof === 0 ? (
          <p className="flex flex-wrap items-center gap-2">
            <Flag kind="ok" icon={<CircleCheckIcon />}>
              תקין
            </Flag>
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
      </SectionCard>
    </>
  );
};
