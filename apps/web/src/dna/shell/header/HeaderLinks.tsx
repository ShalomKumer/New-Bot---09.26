import { NavLink } from 'react-router';
import type { BarLink, BarSignKind } from '../../../hooks/useBarLinks.js';
import { CountSign } from './CountSign.js';
import { barLink, PLACE } from './headerStyles.js';

/** The bar's number: how many, and what it means in words. */
export interface BarSign {
  readonly count: number;
  readonly words: string;
}

/** The numbers the bar can carry, by which link carries them. */
export type BarSigns = Readonly<Record<BarSignKind, BarSign>>;

/** The links sit in the bar from the width `PLACE` says; below that the menu carries them. The link that has the sign carries the number. */
export const HeaderLinks = ({
  links,
  place,
  signs,
}: {
  readonly links: readonly BarLink[];
  readonly place: keyof typeof PLACE;
  readonly signs: BarSigns;
}) => (
  <>
    {links.map((link) => (
      <NavLink key={link.to} to={link.to} className={`${barLink} ${PLACE[place].link}`}>
        {link.label}
        {link.sign !== undefined && (
          <CountSign count={signs[link.sign].count} words={signs[link.sign].words} />
        )}
      </NavLink>
    ))}
  </>
);
