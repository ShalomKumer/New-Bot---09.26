import { Link } from 'react-router';
import { LEGAL_PATHS } from '../lib/legalPaths.js';
import { inlineLinkClassName } from '../dna/ui/buttons/buttonStyles.js';
import { SeriousNote } from '../dna/ui/feedback/SeriousNote.js';
import { ALL_IN_SENTENCE, RISK_LINK, RISK_SENTENCE } from './content.js';

/**
 * The risk of trading, in the serious zone's mark (docs/design/trading.md, round 1), above the strategies and on the page of one of
 * them. Only the page of one strategy adds what the bot trades with: the list says the risk, the page says what pressing the button
 * leads to.
 */
export const RiskNote = ({ withAllIn = false }: { readonly withAllIn?: boolean }) => (
  <SeriousNote>
    {RISK_SENTENCE} {withAllIn && `${ALL_IN_SENTENCE} `}
    <Link to={LEGAL_PATHS.risk} className={inlineLinkClassName}>
      {RISK_LINK}
    </Link>
  </SeriousNote>
);
