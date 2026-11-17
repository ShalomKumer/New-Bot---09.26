import { Fragment } from 'react';
import { Link } from 'react-router';
import { SignInCard } from '../../../dna/shell/SignInCard.js';
import { buttonClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { HOME_LEAD } from '../../../home/content.js';
import { SITE_NAME } from '../../../lib/site.js';

/** The word of the lead that must never break at its hyphen, in the large type of the card (docs/design/home.md, round 1). */
const UNBROKEN_WORD = 'בתת-החשבון';

/**
 * The lead sentence of `content.ts`, with `UNBROKEN_WORD` in a span that does not wrap. The content stays plain text (its test pins
 * "no markup"): the span is made here, and a lead that does not hold the word is shown as it is.
 */
const LeadSentence = () => (
  <p className="text-lead">
    {HOME_LEAD.split(UNBROKEN_WORD).map((part, index) => (
      <Fragment key={index}>
        {index > 0 && <span className="whitespace-nowrap">{UNBROKEN_WORD}</span>}
        {part}
      </Fragment>
    ))}
  </p>
);

/**
 * The gate of the site: the card with Or peeking over it, the site's name as the page's one heading, the one sentence, and the way
 * in - the orange "הרשמה" and the outline "התחברות" (one filled button on a screen, rule 9 of docs/design.md). The buttons stack on a
 * phone and sit side by side from 560 px.
 */
export const GateCard = () => (
  <SignInCard title={SITE_NAME} size="gate">
    <LeadSentence />
    <div className="flex flex-col gap-3 min-[560px]:flex-row">
      <Link to="/register" className={buttonClassName('primary', 'flex-1')}>
        הרשמה
      </Link>
      <Link to="/login" className={buttonClassName('outline', 'flex-1')}>
        התחברות
      </Link>
    </div>
  </SignInCard>
);
