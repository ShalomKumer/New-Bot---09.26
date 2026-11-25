import { NavLink } from 'react-router';
import type { BarLink } from '../../../hooks/useBarLinks.js';
import { CountSign } from './CountSign.js';
import type { BarSigns } from './HeaderLinks.js';
import { menuRow, PLACE } from './headerStyles.js';

/**
 * The menu of a narrow screen: the links, then (for an admin) the operator's, then the account. A line before the operator's links
 * and before the account row. The account row is only for an account that can open the account page: one that has not verified its
 * address has no such page yet, so its menu holds its conversations and nothing else. The caller closes it on Escape, on a tap outside
 * the bar and on any navigation.
 */
export const HeaderMenu = ({
  links,
  place,
  signs,
  withAccount,
}: {
  readonly links: readonly BarLink[];
  readonly place: keyof typeof PLACE;
  readonly signs: BarSigns;
  readonly withAccount: boolean;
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
    </ul>
  );
};
