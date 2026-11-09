import { Link } from 'react-router';
import type { AdminMessageSender } from '../../../api/adminMessagesClient.js';
import { Badge } from '../../../components/ui/Badge.js';
import { LINK } from './messageDisplay.js';

/**
 * Who sent a message: a visitor, whose address is not proven, or an account, with its address
 * and whether it is verified.
 */
export const Sender = ({ from }: { readonly from: AdminMessageSender }) => {
  if (from.kind === 'visitor') {
    return (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <Badge tone="attention">כתובת לא מאומתת</Badge>
        <bdi dir="ltr" className="break-all">
          {from.email}
        </bdi>
      </p>
    );
  }
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      {from.emailVerified === false && <Badge tone="attention">הכתובת בחשבון לא אומתה</Badge>}
      {from.emailVerified === true && <Badge tone="good">חשבון מאומת</Badge>}
      {from.email === null ? (
        <>
          <span className="text-ink-muted">חשבון שנמחק</span>
          <bdi dir="ltr">{from.userId}</bdi>
        </>
      ) : (
        <Link to={`/admin/users/${from.userId}`} dir="ltr" className={`${LINK} break-all`}>
          {from.email}
        </Link>
      )}
    </p>
  );
};
