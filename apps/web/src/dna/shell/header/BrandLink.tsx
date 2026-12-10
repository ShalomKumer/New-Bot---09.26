import { Link } from 'react-router';
import { SITE_NAME } from '../../../lib/site.js';
import { OrMark } from '../../character/OrMark.js';

/**
 * Or's mark and the site's name, a link home. Under 440 px the name is hidden from the eye only (the link keeps its accessible
 * name) and the mark stays, so the theme button and the menu button fit at 375 and at 320 px (the sign-out is in the menu there).
 */
export const BrandLink = () => (
  <Link to="/" className="flex min-h-11 shrink-0 items-center gap-2.5 rounded-full">
    <OrMark />
    <span className="font-display text-lead max-[439px]:sr-only">{SITE_NAME}</span>
  </Link>
);
