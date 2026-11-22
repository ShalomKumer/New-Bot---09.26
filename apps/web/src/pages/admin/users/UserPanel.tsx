import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { AdminUserSummary } from '../../../api/adminUsersClient.js';
import { RecordNote } from '../../../dna/admin/RecordNote.js';
import { SidePanel } from '../../../dna/lists/SplitView.js';
import { InfoCircleIcon } from '../../../dna/icons/icons.js';
import { buttonClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { formatDay } from '../../../lib/dateTime.js';
import { USER_STATUS_LABELS } from './display.js';
import { PEOPLE_PANEL_ID } from './UserPickRow.js';
import { UserFlags } from './UserFlags.js';

const HEADING_ID = 'people-panel-heading';

/** One term and its value in the panel's grid: the term in muted small words, the value in medium weight. */
const PanelFact = ({ term, children }: { readonly term: string; readonly children: ReactNode }) => (
  <>
    <dt className="pt-0.5 text-small text-muted">{term}</dt>
    <dd className="min-w-0 break-words font-medium">{children}</dd>
  </>
);

/**
 * The panel beside the list of people, on a wide screen (rule 18 of docs/design.md). It shows only what the list already holds, so
 * opening it is not a look at the person and is not recorded - and it says so, and says what the full page adds, which IS recorded.
 */
export const UserPanel = ({ user }: { readonly user: AdminUserSummary }) => (
  <SidePanel id={PEOPLE_PANEL_ID} labelledBy={HEADING_ID}>
    <h2 id={HEADING_ID} className="text-lead font-semibold">
      <bdi dir="ltr" className="break-all">
        {user.email}
      </bdi>
    </h2>
    <p className="text-muted">{user.displayName}</p>
    <UserFlags user={user} as="list" />
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4.5 gap-y-3">
      <PanelFact term="מצב החשבון">{USER_STATUS_LABELS[user.status]}</PanelFact>
      <PanelFact term="אימייל">{user.emailVerified ? 'מאומת' : 'לא מאומת'}</PanelFact>
      <PanelFact term="אימות דו-שלבי">{user.twoFactorEnabled ? 'פעיל' : 'כבוי'}</PanelFact>
      <PanelFact term="מסמכים בתוקף">{user.legalCurrent ? 'אושרו' : 'ממתינים לאישור'}</PanelFact>
      <PanelFact term="נרשם">{formatDay(user.createdAt)}</PanelFact>
      <PanelFact term="כניסה אחרונה">
        {user.lastLoginAt === null ? 'לא נכנס עדיין' : formatDay(user.lastLoginAt)}
      </PanelFact>
      <PanelFact term="בוטים">
        <bdi className="num">{user.botCount}</bdi>
      </PanelFact>
    </dl>
    <Link to={`/admin/users/${user.id}`} className={buttonClassName('outline', 'self-start')}>
      לדף המלא
    </Link>
    <RecordNote icon={InfoCircleIcon}>
      הסיכום מראה רק מה שהרשימה כבר הציגה, ולכן אין בו צפייה שנרשמת. הדף המלא מוסיף הסכמות, בוטים
      ואירועי אבטחה, וצפייה בו נרשמת ביומן האבטחה.
    </RecordNote>
  </SidePanel>
);
