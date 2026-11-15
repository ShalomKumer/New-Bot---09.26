import { NavLink } from 'react-router';
import type { ProductLink } from '../../../hooks/useProductLinks.js';
import { menuRow, PLACE } from './headerStyles.js';

/**
 * The menu of a narrow screen: the product links, then (for an admin) the operator's, then the account. A line before the operator's
 * links and before the account row. The caller closes it on Escape, on a tap outside the bar and on any navigation.
 */
export const HeaderMenu = ({
  links,
  place,
}: {
  readonly links: readonly ProductLink[];
  readonly place: keyof typeof PLACE;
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
          </NavLink>
        </li>
      ))}
      <li className="mt-1 border-t border-line pt-2">
        <NavLink to="/account" className={menuRow}>
          החשבון שלי
        </NavLink>
      </li>
    </ul>
  );
};
