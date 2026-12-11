import { CARD_HEADING } from '../../../dna/ui/headingStyles.js';
import { BY_BOT_EMPTY, BY_BOT_HEADING } from '../../../home/panelContent.js';

/**
 * The card of the balance by bot for a person with no bots: the card of the page with bots, with an empty ring in the place of the ring and a line
 * that says it will show from the first bot (the owner, 2026-12-11). The ring is only a drawing of where it will be: it is hidden from a screen
 * reader and holds no piece.
 */
export const EmptyBalanceByBot = () => (
  <section
    aria-labelledby="home-by-bot"
    className="flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface px-5 py-4 shadow-(--sh-card)"
  >
    <h3 id="home-by-bot" className={CARD_HEADING}>
      {BY_BOT_HEADING}
    </h3>
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
      <div
        aria-hidden="true"
        className="size-40 shrink-0 rounded-full border-[23px] border-surface-2"
      />
      <p className="min-w-0 flex-1 basis-56 text-small text-muted">{BY_BOT_EMPTY}</p>
    </div>
  </section>
);
