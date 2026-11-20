import { Link } from 'react-router';
import type { AdminUserSummary } from '../../../api/adminUsersClient.js';
import { userMeta } from './display.js';
import { UserFlags } from './UserFlags.js';

/**
 * One person as a row of the phone's list (rule 18 of docs/design.md): the address is the link and covers the whole row, so the row is
 * one target; the name, the flags and the line of dates are in the row and not in the link's name. It is the narrow drawing of the
 * same people the wide screen draws as buttons beside a panel (`UserPickRow`), with the same id on what takes the focus.
 */
export const UserRow = ({ user }: { readonly user: AdminUserSummary }) => (
  <li className="relative flex flex-col gap-1.5 px-5 py-3.5 hover:bg-surface-2">
    <h2 className="min-w-0 text-field font-semibold">
      <Link
        id={`user-${user.id}`}
        to={`/admin/users/${user.id}`}
        dir="ltr"
        className="break-all outline-hidden after:absolute after:inset-0 focus-visible:after:outline-[2.5px] focus-visible:after:outline-ink focus-visible:after:outline-offset-[-4px]"
      >
        {user.email}
      </Link>
    </h2>
    <p className="text-muted">{user.displayName}</p>
    <UserFlags user={user} as="list" />
    <p className="text-small text-muted">{userMeta(user)}</p>
  </li>
);
