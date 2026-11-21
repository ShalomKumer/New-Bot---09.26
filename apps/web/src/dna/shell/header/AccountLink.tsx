import { NavLink } from 'react-router';
import { useAuth } from '../../../contexts/AuthContext.js';
import { UserIcon } from '../../icons/icons.js';
import { barLink, type PLACE } from './headerStyles.js';

/**
 * The signed-in person's name. For a verified account it is the way to the account page, and its accessible name says where it
 * goes; for one that has not verified its address it is plain text, because the account page is not theirs yet. It leaves the bar
 * below 720 px (the menu has "החשבון שלי").
 */
export const AccountLink = ({ place }: { readonly place: keyof typeof PLACE }) => {
  const { user } = useAuth();

  if (user === null) return null;

  if (!user.emailVerified) {
    return (
      <span className="hidden max-w-44 truncate px-2 text-label text-muted min-[720px]:inline">
        {user.displayName}
      </span>
    );
  }

  return (
    <NavLink
      to="/account"
      aria-label={`החשבון של ${user.displayName}`}
      className={`${barLink} hidden min-w-0 gap-2 min-[720px]:inline-flex`}
    >
      <UserIcon />
      {/* Beside an admin's six links, with a number on one of them, the name leaves the bar below 1280 px: the link is its icon then, and
          its name is still "החשבון של ..." for a screen reader. A long name does not fit the bar from 1040 (measured in the browser). */}
      <span
        className={`truncate ${place === 'many' ? 'hidden max-w-36 min-[1280px]:inline' : 'max-w-36'}`}
      >
        {user.displayName}
      </span>
    </NavLink>
  );
};
