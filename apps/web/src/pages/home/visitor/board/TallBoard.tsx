import { ChartCandleIcon } from '../../../../dna/icons/icons.js';
import { HOME_BOARD } from '../../../../home/content.js';
import { BoardHub } from './BoardHub.js';
import { BoardTile } from './BoardTile.js';
import { BoardWires } from './BoardWires.js';
import { TARGET_ICON } from './boardIcons.js';
import { TALL } from './boardLayout.js';
import { ExchangeTags } from './ExchangeTag.js';

/** The width of the words under a square tile, centred on it. */
const WORD_WIDTH = 72;

/**
 * The tall drawing of the board, below 1024 px: the strategy as a square on top, the site under it, and the four bots in one row of
 * square tiles with a word under each, the first at the right. Nothing is squeezed: a tile that is only an icon and a short word fits
 * at 320 px. Placed from `TALL`; the caller gives it its name and its size.
 */
export const TallBoard = () => {
  const strategyCentre = TALL.strategy.left + TALL.strategy.width / 2;

  return (
    <>
      <BoardWires shape={TALL} />
      <BoardTile box={TALL.strategy} id="strategy" className="flex items-center justify-center">
        <ChartCandleIcon className="size-8" />
      </BoardTile>
      <div
        className="absolute flex w-[200px] flex-col items-center text-center"
        style={{
          left: strategyCentre - 100,
          top: TALL.strategy.top + TALL.strategy.height + 8,
        }}
      >
        <span className="text-label font-semibold">
          <bdi>{HOME_BOARD.strategy.title}</bdi>
        </span>
        <span className="text-caption text-muted">{HOME_BOARD.strategy.text}</span>
      </div>
      <span
        className="absolute text-caption font-semibold text-muted"
        style={{ left: TALL.signalWord.left, top: TALL.signalWord.top }}
      >
        {HOME_BOARD.signal}
      </span>
      <BoardHub box={TALL.hub} small />
      {HOME_BOARD.targets.map((target, index) => {
        const box = TALL.targets[index];
        const Icon = TARGET_ICON[target.id];
        if (box === undefined) return null;
        return (
          <div key={target.id}>
            <BoardTile
              box={box}
              id={target.id}
              mine={target.id === 'mine'}
              className="flex items-center justify-center"
            >
              <Icon className="size-8" />
            </BoardTile>
            <span
              className={`absolute text-center text-caption font-semibold ${
                target.id === 'mine' ? 'text-brand' : ''
              }`}
              style={{
                left: box.left + box.width / 2 - WORD_WIDTH / 2,
                top: box.top + box.height + 8,
                width: WORD_WIDTH,
              }}
            >
              {target.short}
            </span>
          </div>
        );
      })}
      <div
        className="absolute flex flex-wrap items-center justify-center gap-2 text-center text-caption text-muted"
        style={{ left: TALL.exchange.left, top: TALL.exchange.top, width: TALL.exchange.width }}
      >
        <span>{HOME_BOARD.note}</span>
        <ExchangeTags />
      </div>
    </>
  );
};
