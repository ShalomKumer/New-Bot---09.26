import { Link } from 'react-router';
import { SeriousNote } from '../../../dna/ui/feedback/SeriousNote.js';
import { HOME_HEADINGS, HOME_RISK_LINK } from '../../../home/content.js';
import { RISK } from '../../../legal/risk.js';
import { LEGAL_PATHS } from '../../../lib/legalPaths.js';
import { SECTION_HEADING } from '../../../dna/ui/headingStyles.js';

/**
 * The risk, beside the way in and in the disclosure's own words (one source), not behind a link: a straight bordered note with the
 * warning icon - the serious zone, never a sticker, never tilted (docs/design.md, rules 1 and 2). It is a region of its own, so a
 * screen reader can jump to it. The link to the whole text is 44 px high.
 */
export const RiskNote = () => (
  <section aria-labelledby="home-risk">
    <SeriousNote>
      <div className="flex flex-col gap-2.5">
        <h2 id="home-risk" className={SECTION_HEADING}>
          {HOME_HEADINGS.risk}
        </h2>
        <p className="text-body leading-7">{RISK.summary}</p>
        {/* A direct child of a flex column is stretched: `self-start` keeps the pressable area to the words. */}
        <Link
          to={LEGAL_PATHS.risk}
          className="inline-flex min-h-11 items-center self-start font-semibold text-link underline decoration-[1.5px] underline-offset-[3px]"
        >
          {HOME_RISK_LINK}
        </Link>
      </div>
    </SeriousNote>
  </section>
);
