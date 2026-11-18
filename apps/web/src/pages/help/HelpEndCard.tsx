import { useRef } from 'react';
import { Link } from 'react-router';
import { OrPeek } from '../../dna/character/OrPeek.js';
import { OR_ROOM } from '../../dna/character/orRoom.js';
import { buttonClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import { HELP_END } from '../../help/pageContent.js';

/**
 * The way out at the end of the page (docs/design/help-contact.md, round 1): the card of the sign-in pages with Or peeking over its top
 * edge, one sentence and the orange "יצירת קשר". It is the only place the character is on this page, at the end and away from every
 * answer about money, risk and the law. It is a card of its own, not `SignInCard`: that one is a whole page (the page's `h1`, the spring
 * of a page arriving), and this one sits at the bottom of a long page, so its spring would play out of sight.
 */
export const HelpEndCard = () => {
  const card = useRef<HTMLDivElement>(null);

  return (
    <div className={`mx-auto w-full max-w-[560px] ${OR_ROOM}`}>
      <Card as="section" ref={card} aria-labelledby="help-end" className="relative">
        <OrPeek scope={card} />
        <h2 id="help-end" className="text-section font-semibold">
          {HELP_END.heading}
        </h2>
        <p className="text-muted">{HELP_END.text}</p>
        <Link to="/contact" className={buttonClassName('primary', 'w-full')}>
          {HELP_END.button}
        </Link>
      </Card>
    </div>
  );
};
