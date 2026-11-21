import { NavLink } from 'react-router';
import type { BarLink } from '../../../hooks/useBarLinks.js';
import { CountSign } from './CountSign.js';
import { barLink, PLACE } from './headerStyles.js';

/** The bar's number: how many, and what it means in words. */
export interface BarSign {
  readonly count: number;
  readonly words: string;
}

/** The links sit in the bar from the width `PLACE` says; below that the menu carries them. The link that has the sign carries the number. */
export const HeaderLinks = ({
  links,
  place,
  sign,
}: {
  readonly links: readonly BarLink[];
  readonly place: keyof typeof PLACE;
  readonly sign: BarSign;
}) => (
  <>
    {links.map((link) => (
      <NavLink key={link.to} to={link.to} className={`${barLink} ${PLACE[place].link}`}>
        {link.label}
        {link.sign === true && <CountSign count={sign.count} words={sign.words} />}
      </NavLink>
    ))}
  </>
);
