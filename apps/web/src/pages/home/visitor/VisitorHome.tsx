import { PageShell } from '../../../dna/shell/PageShell.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { HOME_NOTICE } from '../../../home/content.js';
import { SITE_NAME } from '../../../lib/site.js';
import { VisitorBar } from './bar/VisitorBar.js';
import { SignalBoard } from './board/SignalBoard.js';
import { FactCards } from './FactCards.js';
import { HelpSection } from './HelpSection.js';
import { HeroTitle } from './HeroTitle.js';
import { HomeFaq } from './HomeFaq.js';
import { StepStickers } from './StepStickers.js';

/** The column the notice shares with the opening below it: 760 px, in the middle. */
const COLUMN = 'mx-auto w-full max-w-[760px]';

/**
 * The home page of a visitor (docs/design/home.md, "The opening of 2026-12-10", which replaced round 1's gate card): the bar that floats
 * at the top with the sections and the way in, the service notice while its switch is on, the site's name in the big size with its
 * sentence, the board that draws the way of a signal, how it works, what to know (the four facts, open), questions and answers, and
 * the help card with Or. The way in is the bar's orange "הרשמה", the page's one filled button. The risk card that stood under the old
 * gate was taken off on 2026-12-10 (the owner's decision); the risk is still told in the facts, in the footer's link and in the
 * document a person accepts when registering. The footer is the shell's. The tab says the site's name.
 */
export const VisitorHome = () => (
  <PageShell title={SITE_NAME} bar={<VisitorBar />}>
    <div className="flex flex-col gap-11 min-[720px]:gap-16">
      {HOME_NOTICE !== null && (
        <div className={COLUMN}>
          <Alert tone="info">{HOME_NOTICE}</Alert>
        </div>
      )}
      <HeroTitle />
      <SignalBoard />
      <StepStickers />
      <FactCards />
      <HomeFaq />
      <HelpSection />
    </div>
  </PageShell>
);
