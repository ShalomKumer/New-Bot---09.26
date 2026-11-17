import { PageShell } from '../../../dna/shell/PageShell.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { HOME_NOTICE } from '../../../home/content.js';
import { SITE_NAME } from '../../../lib/site.js';
import { FactCards } from './FactCards.js';
import { GateCard } from './GateCard.js';
import { HelpSection } from './HelpSection.js';
import { RiskNote } from './RiskNote.js';
import { StepStickers } from './StepStickers.js';

/** The column the notice and the risk share with the card above them: 640 px, in the middle. */
const COLUMN = 'mx-auto w-full max-w-[640px]';

/**
 * The home page of a visitor (docs/design/home.md, round 1): the notice that the service is still being built, the gate (Or over
 * the card with the site's name, the sentence and the way in), the risk straight under it, then how it works, what to know and where
 * to ask. The header and the footer are the shell's. The tab says the site's name.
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
      {/* Pulled up a little: the gap above is meant for the space between sections, and the risk belongs to the card. */}
      <div className={`${COLUMN} -mt-3`}>
        <RiskNote />
      </div>
      <StepStickers />
      <FactCards />
      <HelpSection />
    </div>
  </PageShell>
);
