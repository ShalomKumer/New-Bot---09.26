import { PageShell } from '../../../dna/shell/PageShell.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { HOME_NOTICE } from '../../../home/content.js';
import { SITE_NAME } from '../../../lib/site.js';
import { FactCards } from './FactCards.js';
import { GateCard } from './GateCard.js';
import { HelpSection } from './HelpSection.js';
import { StepStickers } from './StepStickers.js';

/** The column the notice shares with the card below it: 640 px, in the middle. */
const COLUMN = 'mx-auto w-full max-w-[640px]';

/**
 * The home page of a visitor (docs/design/home.md, round 1): the service notice while its switch is on, the gate (Or over the card
 * with the site's name, the sentence and the way in), then how it works, what to know and where to ask. The risk card that stood
 * under the gate was taken off on 2026-12-10 (the owner's decision); the risk is still told in the facts, in the footer's link and
 * in the document a person accepts when registering. The header and the footer are the shell's. The tab says the site's name.
 */
export const VisitorHome = () => (
  <PageShell title={SITE_NAME}>
    <div className="flex flex-col gap-7 min-[720px]:gap-11">
      {HOME_NOTICE !== null && (
        <div className={COLUMN}>
          <Alert tone="info">{HOME_NOTICE}</Alert>
        </div>
      )}
      <GateCard />
      <StepStickers />
      <FactCards />
      <HelpSection />
    </div>
  </PageShell>
);
