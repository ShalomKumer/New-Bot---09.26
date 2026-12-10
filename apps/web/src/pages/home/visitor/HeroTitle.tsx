import { Fragment } from 'react';
import { HOME_LEAD } from '../../../home/content.js';
import { SITE_NAME } from '../../../lib/site.js';

/** The word of the lead that must never break at its hyphen, in the large type of the opening (docs/design/home.md, round 1). */
const UNBROKEN_WORD = 'בתת-החשבון';

/**
 * The lead sentence of `content.ts`, with `UNBROKEN_WORD` in a span that does not wrap. The content stays plain text (its test pins
 * "no markup"): the span is made here, and a lead that does not hold the word is shown as it is.
 */
const LeadSentence = () => (
  <p className="max-w-[640px] text-lead">
    {HOME_LEAD.split(UNBROKEN_WORD).map((part, index) => (
      <Fragment key={index}>
        {index > 0 && <span className="whitespace-nowrap">{UNBROKEN_WORD}</span>}
        {part}
      </Fragment>
    ))}
  </p>
);

/**
 * The opening of the visitor's home page (docs/design/home.md, "The opening of 2026-12-10"): the site's name as the page's one `h1`
 * in the big size, 46 px and from 720 px 88 px (two tokens, never a clamp), and the one sentence under it. No button here: the bar
 * above carries the way in, and a page has one filled button (rule 9 of docs/design.md). The heading is focusable for `RouteFocus`
 * and the skip link, as the sign-in pages' headings are.
 */
export const HeroTitle = () => (
  <div className="mx-auto flex w-full max-w-[760px] flex-col items-center gap-5 pt-2 text-center min-[720px]:pt-8">
    <h1 tabIndex={-1} className="font-display text-hero-sm outline-none min-[720px]:text-hero">
      {SITE_NAME}
    </h1>
    <LeadSentence />
  </div>
);
