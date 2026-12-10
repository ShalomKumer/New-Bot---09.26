import { SeriousNote } from '../../dna/ui/feedback/SeriousNote.js';
import { REAL_MONEY_KEY_LEAD, REAL_MONEY_KEY_POINTS } from './realMoneyWords.js';

/**
 * What the key's screen says first when the money is real: a dedicated sub-account, a key that can trade spot and nothing else, locked to
 * the site's address. In the serious zone's mark (money and risk): no character, no sticker. The same sentences on every screen that asks
 * a key of the real exchange, so the pages cannot say different things about one rule.
 */
export const RealMoneyKeyNote = () => (
  <SeriousNote>
    <p>{REAL_MONEY_KEY_LEAD}</p>
    <ul role="list" className="mt-2 flex list-disc flex-col gap-1 ps-5">
      {REAL_MONEY_KEY_POINTS.map((point) => (
        <li key={point}>{point}</li>
      ))}
    </ul>
  </SeriousNote>
);
