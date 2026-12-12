import { AssetAmount } from '../../../dna/money/AssetAmount.js';
import { Num } from '../../../dna/ui/Num.js';
import { CARD_HEADING } from '../../../dna/ui/headingStyles.js';
import {
  BY_BOT_HEADING,
  BY_BOT_NOT_YET,
  BY_BOT_ONLY_ONE,
  byBotRingLabel,
  percentWords,
} from '../../../home/panelContent.js';
import { BalanceDonut, PIECE_COLOURS } from './BalanceDonut.js';
import type { BalanceShare } from './homeMoney.js';

const SWATCHES: Record<(typeof PIECE_COLOURS)[number], string> = {
  brand: 'bg-brand',
  sky: 'bg-sky',
  butter: 'bg-butter',
  ink: 'bg-ink',
  'line-strong': 'bg-line-strong',
};

/**
 * How the free balance is divided between the bots, as a card: a ring and, beside it, the legend - each bot, its balance and its share in
 * percent. The legend is the meaning; the ring only shows it. One bot is a whole ring, 100% (the owner, 2026-12-11), with a line that says why it
 * is whole. With nothing to show - the balance not read, or in more than one coin - the card says when the ring will appear.
 */
export const BalanceByBot = ({ shares }: { readonly shares: readonly BalanceShare[] | null }) => (
  <section
    aria-labelledby="home-by-bot"
    className="flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface px-5 py-4 shadow-(--sh-card)"
  >
    <h3 id="home-by-bot" className={CARD_HEADING}>
      {BY_BOT_HEADING}
    </h3>
    {shares === null ? (
      <p className="text-small text-muted">{BY_BOT_NOT_YET}</p>
    ) : (
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <BalanceDonut
          shares={shares}
          label={byBotRingLabel(
            shares.map((share) => `${share.name} ${percentWords(share.permille)}`),
          )}
        />
        <ul role="list" className="flex min-w-0 flex-1 basis-56 flex-col gap-2.5">
          {shares.map((share, index) => (
            <li key={share.connectionId} className="flex items-center gap-2.5 text-small">
              <span
                aria-hidden="true"
                className={`size-3.5 shrink-0 rounded-sm border-[1.5px] border-line-strong ${SWATCHES[PIECE_COLOURS[index % PIECE_COLOURS.length] ?? 'brand']}`}
              />
              <span className="min-w-0 flex-1 truncate">
                {share.name} <span className="text-muted">· {share.label}</span>
              </span>
              <AssetAmount value={share.free} asset={share.asset} />
              <span className="min-w-12 text-end text-muted">
                <Num>{percentWords(share.permille)}</Num>
              </span>
            </li>
          ))}
        </ul>
      </div>
    )}
    {shares !== null && shares.length === 1 && (
      <p className="text-small text-muted">{BY_BOT_ONLY_ONE}</p>
    )}
  </section>
);
