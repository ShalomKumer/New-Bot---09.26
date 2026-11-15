import { NavLink } from 'react-router';
import { INLINE_FROM, navLinkBase } from './navbarStyles.js';
import type { ProductLink } from '../../../hooks/useProductLinks.js';

/** The links sit in the bar itself from the width `INLINE_FROM` says; below that the menu carries them. */
export const ProductLinks = ({
  links,
  inlineFrom,
}: {
  readonly links: readonly ProductLink[];
  readonly inlineFrom: keyof typeof INLINE_FROM;
}) => (
  <>
    {links.map((link) => (
      <NavLink
        key={link.to}
        to={link.to}
        className={`${navLinkBase} ${INLINE_FROM[inlineFrom].link}`}
      >
        {link.label}
      </NavLink>
    ))}
  </>
);
