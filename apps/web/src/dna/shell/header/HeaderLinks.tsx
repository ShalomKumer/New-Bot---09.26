import { NavLink } from 'react-router';
import type { ProductLink } from '../../../hooks/useProductLinks.js';
import { barLink, PLACE } from './headerStyles.js';

/** The links sit in the bar from the width `PLACE` says; below that the menu carries them. */
export const HeaderLinks = ({
  links,
  place,
}: {
  readonly links: readonly ProductLink[];
  readonly place: keyof typeof PLACE;
}) => (
  <>
    {links.map((link) => (
      <NavLink key={link.to} to={link.to} className={`${barLink} ${PLACE[place].link}`}>
        {link.label}
      </NavLink>
    ))}
  </>
);
