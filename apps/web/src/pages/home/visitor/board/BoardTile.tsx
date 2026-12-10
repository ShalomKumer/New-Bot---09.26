import type { CSSProperties, ReactNode } from 'react';
import type { Box } from './boardLayout.js';

/** A box of the board as the inline style that places it: the board is a drawing with pixel positions (`boardLayout.ts`). */
export const placeStyle = (box: Box): CSSProperties => ({
  left: box.left,
  top: box.top,
  width: box.width,
  height: box.height,
});

/**
 * One tile of the board: a clean white box with a line round it, placed from its box. The tile of the bot of the person reading wears
 * the brand colour on its edge, so the picture says "this one is yours" with a line and not with a colour alone (the words say it too).
 * `id` names the bot for a test and for the icon; the tile itself is not interactive.
 */
export const BoardTile = ({
  box,
  id,
  mine = false,
  className = '',
  children,
}: {
  readonly box: Box;
  readonly id: string;
  readonly mine?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}) => (
  <div
    data-board-tile={id}
    style={placeStyle(box)}
    className={`absolute rounded-card bg-surface shadow-(--sh-card) ${
      mine ? 'border-2 border-brand' : 'border-[1.5px] border-line-strong'
    } ${className}`.trim()}
  >
    {children}
  </div>
);
