import type { AdminUserSummary } from '../../../api/adminUsersClient.js';
import { Badge, type BadgeTone } from '../../../components/ui/Badge.js';
import { USER_STATUS_LABELS, USER_STATUS_TONES } from './display.js';

/** Only what is out of the ordinary: an active, verified account that has accepted the documents says nothing. */
export const FlagsOf = ({ user }: { readonly user: AdminUserSummary }) => {
  const flags: { readonly key: string; readonly tone: BadgeTone; readonly text: string }[] = [];
  if (user.status !== 'active') {
    flags.push({
      key: 'status',
      tone: USER_STATUS_TONES[user.status],
      text: USER_STATUS_LABELS[user.status],
    });
  }
  if (user.role === 'admin') flags.push({ key: 'admin', tone: 'neutral', text: 'מנהל' });
  if (!user.emailVerified) flags.push({ key: 'email', tone: 'attention', text: 'אימייל לא מאומת' });
  if (user.twoFactorEnabled) {
    flags.push({ key: 'two-factor', tone: 'neutral', text: 'אימות דו-שלבי' });
  }
  if (!user.legalCurrent) {
    flags.push({ key: 'legal', tone: 'attention', text: 'לא אישר את המסמכים בתוקף' });
  }
  if (flags.length === 0) return null;
  return (
    <ul role="list" className="flex flex-wrap gap-2">
      {flags.map((flag) => (
        <li key={flag.key}>
          <Badge tone={flag.tone}>{flag.text}</Badge>
        </li>
      ))}
    </ul>
  );
};
