import { NavLink } from 'react-router';
import type { BarLink } from '../../../hooks/useBarLinks.js';
import { CountSign } from './CountSign.js';
import type { BarSigns } from './HeaderLinks.js';
import { menuButtonRow, menuRow, PLACE } from './headerStyles.js';
import { SignOutButton } from './SignOutButton.js';

/**
 * The menu of a narrow screen: the links, then (for an admin) the operator's, then the account, and last the way out - the sign-out
 * leaves the bar at the width where the links do (the owner, 2026-12-10). A line before the operator's links, before the account row
 * and before the sign-out. The account row is only for an account that can open the account page: one that has not verified its
 * address has no such page yet, so its menu holds its conversations and the way out. The caller closes it on Escape, on a tap outside
 * the bar and on any navigation; a sign-out that failed leaves it open, with the warning under the bar.
 */
export const HeaderMenu = ({
  links,
  place,
  signs,
  withAccount,
  leaving,
  onSignOut,
}: {
  readonly links: readonly BarLink[];
  readonly place: keyof typeof PLACE;
  readonly signs: BarSigns;
  readonly withAccount: boolean;
  /** A sign-out is under way (shared with the button of the bar). */
  readonly leaving: boolean;
  readonly onSignOut: () => void;
}) => {
  const firstAdmin = links.findIndex((link) => link.to.startsWith('/admin'));

  return (
    <ul role="list" id="mobile-menu" className={`flex flex-col gap-1 pb-3 ${PLACE[place].menu}`}>
      {links.map((link, index) => (
        <li
          key={link.to}
          className={index === firstAdmin ? 'mt-1 border-t border-line pt-2' : undefined}
        >
          <NavLink to={link.to} className={menuRow}>
            {link.label}
            {link.sign !== undefined && (
              <CountSign count={signs[link.sign].count} words={signs[link.sign].words} />
            )}
          </NavLink>
        </li>
      ))}
      {withAccount && (
        <li className="mt-1 border-t border-line pt-2">
          <NavLink to="/account" className={menuRow}>
            החשבון שלי
          </NavLink>
        </li>
      )}
      <li className="mt-1 border-t border-line pt-2">
        <SignOutButton leaving={leaving} onSignOut={onSignOut} className={menuButtonRow} />
      </li>
    </ul>
  );
};
