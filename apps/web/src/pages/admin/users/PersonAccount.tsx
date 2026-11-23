import type { AdminUserDetail } from '../../../api/adminUsersClient.js';
import { SectionCard } from '../../../dna/admin/SectionCard.js';
import { AlertCircleIcon } from '../../../dna/icons/icons.js';
import { Flag } from '../../../dna/ui/feedback/Flag.js';
import { Fact, Facts } from '../../../dna/ui/Facts.js';
import { Moment } from '../../../dna/ui/Moment.js';
import { USER_STATUS_LABELS } from './display.js';
import { STATUS_KINDS } from './userFlagSpecs.js';

/**
 * The account card of one person's page, in the same order as the panel of the list: the address, the name, the id, the state, the
 * role, the address's proof, two-factor, the ways to sign in, the documents, and the two dates. When the documents are not accepted the
 * product is closed to the person, which is the first fact support asks about: it is a bordered note across the whole row, with the
 * two versions on their own lines under it (docs/design/admin.md, round 2).
 */
export const PersonAccount = ({ user }: { readonly user: AdminUserDetail['user'] }) => (
  <SectionCard title="חשבון">
    <Facts>
      <Fact term="אימייל" ltr stacked>
        {user.email}
      </Fact>
      <Fact term="שם">{user.displayName}</Fact>
      <Fact term="מזהה" ltr stacked>
        {user.id}
      </Fact>
      <Fact term="מצב">
        <Flag kind={STATUS_KINDS[user.status]}>{USER_STATUS_LABELS[user.status]}</Flag>
      </Fact>
      <Fact term="תפקיד">{user.role === 'admin' ? 'מנהל' : 'משתמש'}</Fact>
      <Fact term="אימייל מאומת">{user.emailVerified ? 'כן' : 'לא'}</Fact>
      <Fact term="אימות דו-שלבי">{user.twoFactorEnabled ? 'מופעל' : 'כבוי'}</Fact>
      <Fact term="דרכי כניסה">
        {[user.signIn.password && 'סיסמה', user.signIn.google && 'Google']
          .filter((way): way is string => way !== false)
          .join(' · ')}
      </Fact>
      <Fact term="מסמכים" stacked={!user.legalCurrent}>
        {user.legalCurrent ? (
          'אישר את הגרסה שבתוקף'
        ) : (
          <span className="flex flex-col gap-1.5 rounded-alert border-[1.5px] border-ink px-4 py-3">
            <span className="flex items-start gap-2.5">
              <AlertCircleIcon className="mt-0.5" />
              <span>לא אישר את הגרסה שבתוקף, והמוצר סגור בפניו עד שיאשר</span>
            </span>
            <span className="text-small text-muted">
              תנאים: {user.termsVersion ?? 'לא אישר'} · פרטיות: {user.privacyVersion ?? 'לא אישר'}
            </span>
          </span>
        )}
      </Fact>
      <Fact term="נרשם">
        <Moment iso={user.createdAt} />
      </Fact>
      <Fact term="כניסה אחרונה">
        {user.lastLoginAt === null ? 'לא נכנס עדיין' : <Moment iso={user.lastLoginAt} />}
      </Fact>
    </Facts>
  </SectionCard>
);
