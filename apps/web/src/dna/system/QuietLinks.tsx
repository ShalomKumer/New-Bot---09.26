import { Link } from 'react-router';
import { textActionClassName } from '../ui/buttons/buttonStyles.js';

export interface QuietLink {
  readonly to: string;
  readonly label: string;
}

export interface QuietLinksProps {
  readonly links: readonly QuietLink[];
}

/**
 * The way out for a person who does not want the button: a row of plain links under it, never a second button that competes with it
 * (docs/design/system-pages.md, round 1 and rule 1). Each is 44 px high, and the row wraps on a narrow screen.
 */
export const QuietLinks = ({ links }: QuietLinksProps) => (
  <ul role="list" className="flex flex-wrap justify-center gap-x-2">
    {links.map(({ to, label }) => (
      <li key={to}>
        <Link to={to} className={textActionClassName('link')}>
          {label}
        </Link>
      </li>
    ))}
  </ul>
);
