import type { AdminBotRiskCounts } from '../../../api/adminConsentsClient.js';
import { NumberTile, Tiles } from '../../../dna/admin/NumberTile.js';
import { share } from './display.js';

/** The bots by the risk disclosure on record: counts only, four tiles. */
export const BotTiles = ({ counts }: { readonly counts: AdminBotRiskCounts }) => (
  <Tiles four>
    <NumberTile label="בוטים" value={counts.total} />
    <NumberTile
      label="באישור הגרסה בתוקף"
      value={counts.current}
      share={share(counts.current, counts.total)}
    />
    <NumberTile
      label="באישור גרסה אחרת"
      value={counts.older}
      share={share(counts.older, counts.total)}
    />
    <NumberTile
      label="בלי אישור רשום"
      value={counts.none}
      share={share(counts.none, counts.total)}
    />
  </Tiles>
);
