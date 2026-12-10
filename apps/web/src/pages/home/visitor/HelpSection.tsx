import { useRef } from 'react';
import { Link } from 'react-router';
import { OrPeek } from '../../../dna/character/OrPeek.js';
import { OR_ROOM } from '../../../dna/character/orRoom.js';
import { textActionClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { JUMP_TARGET, SECTION_HEADING } from '../../../dna/ui/headingStyles.js';
import { Card } from '../../../dna/ui/surfaces/Card.js';
import {
  HOME_HEADINGS,
  HOME_HELP_LINKS,
  HOME_HELP_TEXT,
  HOME_SECTION_IDS,
} from '../../../home/content.js';

/**
 * For whoever cannot get in, or did not find what they wanted, at the foot of the page: a card with Or peeking over it (the only place
 * the character is on this page, at the end and far from every fact about money and risk - the same card as the help page's), a
 * sentence, and the help page and writing to the operator as quiet 44 px links. The card is not `SignInCard`: that one is a whole page
 * with its own `h1`, and this one sits at the bottom of a long page, where Or's spring would play out of sight.
 */
export const HelpSection = () => {
  const card = useRef<HTMLDivElement>(null);

  return (
    <div className={`mx-auto w-full max-w-[560px] ${OR_ROOM}`}>
      <Card
        as="section"
        ref={card}
        aria-labelledby={HOME_SECTION_IDS.help}
        className="relative items-center text-center"
      >
        <OrPeek scope={card} />
        <h2
          id={HOME_SECTION_IDS.help}
          tabIndex={-1}
          className={`${SECTION_HEADING} ${JUMP_TARGET}`}
        >
          {HOME_HEADINGS.help}
        </h2>
        <p className="leading-7">{HOME_HELP_TEXT}</p>
        <ul role="list" className="flex flex-wrap justify-center gap-x-3.5">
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
      </Card>
    </div>
  );
};
