import { Link } from 'react-router';
import { textActionClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { HOME_HEADINGS, HOME_HELP_LINKS, HOME_HELP_TEXT } from '../../../home/content.js';
import { SECTION_HEADING } from '../../../dna/ui/headingStyles.js';

/** For whoever cannot get in, or did not find what they wanted: the help page and writing to the operator, as quiet 44 px links. */
export const HelpSection = () => (
  <section aria-labelledby="home-help" className="flex flex-col gap-3">
    <h2 id="home-help" className={SECTION_HEADING}>
      {HOME_HEADINGS.help}
    </h2>
    <p className="leading-7">{HOME_HELP_TEXT}</p>
    {/* The links start at the edge of the text: their own padding is pulled back, so the words line up with the sentence above. */}
    <ul role="list" className="-ms-2.5 flex flex-wrap gap-x-3.5">
      <li>
        <Link to="/help" className={textActionClassName('link')}>
          {HOME_HELP_LINKS.help}
        </Link>
      </li>
      <li>
        <Link to="/contact" className={textActionClassName('link')}>
          {HOME_HELP_LINKS.contact}
        </Link>
      </li>
    </ul>
  </section>
);
