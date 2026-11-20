import { Link } from 'react-router';
import type { AdminMessageSender } from '../../../api/adminMessagesClient.js';
import { inlineLinkClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { Flag } from '../../../dna/ui/feedback/Flag.js';

/**
 * Who sent a message: a visitor, whose address is not proven, or an account, with its address and whether it is verified. A person with
 * an account is a link to their page where there is a place for a link (the reader, the card), and plain text in a row of the list,
 * which is a button and holds no link. It is a `span`, so it can stand in a paragraph or in a button.
 */
export const Sender = ({
  from,
  linked,
}: {
  readonly from: AdminMessageSender;
  readonly linked: boolean;
}) => {
  if (from.kind === 'visitor') {
    return (
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Flag kind="notice">כתובת לא מאומתת</Flag>
        <bdi dir="ltr" className="break-all">
          {from.email}
        </bdi>
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {from.emailVerified === false && <Flag kind="notice">הכתובת בחשבון לא אומתה</Flag>}
      {from.emailVerified === true && <Flag kind="ok">חשבון מאומת</Flag>}
      {from.email === null ? (
        <>
          <Flag kind="quiet">חשבון שנמחק</Flag>
          <bdi dir="ltr">{from.userId}</bdi>
        </>
      ) : linked ? (
        <Link
          to={`/admin/users/${from.userId}`}
          dir="ltr"
          className={`${inlineLinkClassName} break-all`}
        >
          {from.email}
        </Link>
      ) : (
        <bdi dir="ltr" className="break-all">
          {from.email}
        </bdi>
      )}
    </span>
  );
};
