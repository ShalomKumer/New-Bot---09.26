import type { BalanceShare } from './homeMoney.js';

const RADIUS = 70;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** A little of every piece is left as a gap in the surface's colour, so two pieces never melt into one. A ring of one piece is whole: no gap. */
const GAP = 2.4;

/** The colours of the pieces: tokens only, in an order that keeps neighbours apart in lightness. */
export const PIECE_COLOURS = ['brand', 'sky', 'butter', 'ink', 'line-strong', 'brand'] as const;
const STROKES: Record<(typeof PIECE_COLOURS)[number], string> = {
  brand: 'stroke-brand',
  sky: 'stroke-sky',
  butter: 'stroke-butter',
  ink: 'stroke-ink',
  'line-strong': 'stroke-line-strong',
};

/**
 * The ring of how the balance is divided: one piece for each bot, the length of its share. It is decoration for the eyes - the meaning is
 * in the legend beside it, in words and percentages - so it is one image with a label of the percentages and no figure of money in it (the
 * pieces' colours alone are not enough to tell, light ones on white reach only 1.4:1, and the legend does not rely on them).
 */
export const BalanceDonut = ({
  shares,
  label,
}: {
  readonly shares: readonly BalanceShare[];
  readonly label: string;
}) => {
  // Where each piece starts: the permille of every piece before it.
  const starts = shares.map((_, index) =>
    shares.slice(0, index).reduce((sum, share) => sum + share.permille, 0),
  );
  return (
    <svg viewBox="0 0 180 180" role="img" aria-label={label} className="size-40 shrink-0">
      <circle
        cx="90"
        cy="90"
        r={RADIUS}
        fill="none"
        strokeWidth="26"
        className="stroke-surface-2"
      />
      {shares.map((share, index) => {
        const length = (CIRCUMFERENCE * share.permille) / 1000;
        const dash = Math.max(length - (shares.length > 1 ? GAP : 0), 0);
        const offset = -((CIRCUMFERENCE * (starts[index] ?? 0)) / 1000);
        const colour = PIECE_COLOURS[index % PIECE_COLOURS.length] ?? 'brand';
        return (
          <circle
            key={share.connectionId}
            cx="90"
            cy="90"
            r={RADIUS}
            fill="none"
            strokeWidth="26"
            strokeDasharray={`${dash} ${CIRCUMFERENCE - dash}`}
            strokeDashoffset={offset}
            transform="rotate(-90 90 90)"
            className={STROKES[colour]}
          />
        );
      })}
    </svg>
  );
};
