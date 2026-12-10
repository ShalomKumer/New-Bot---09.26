import { ChartCandleIcon } from '../../../../dna/icons/icons.js';
import { HOME_BOARD } from '../../../../home/content.js';
import { BoardHub } from './BoardHub.js';
import { BoardTile } from './BoardTile.js';
import { BoardWires } from './BoardWires.js';
import { ICON_SQUARE, TARGET_ICON } from './boardIcons.js';
import { WIDE } from './boardLayout.js';
import { ExchangeTags } from './ExchangeTag.js';

/**
 * The wide drawing of the board, from 1024 px: the strategy at the right, the site in the middle, the four bots in a column at the
 * left, each tile with who it is and what it has. Placed from `WIDE`, never scaled. The caller gives it its name and its size.
 */
export const WideBoard = () => (
  <>
    <BoardWires shape={WIDE} />
    <span
      className="absolute text-label font-semibold text-muted"
      style={{ left: WIDE.signalWord.left, top: WIDE.signalWord.top }}
    >
      {HOME_BOARD.signal}
    </span>
    <div
      className="absolute flex"
      style={{ left: WIDE.exchange.left, top: WIDE.exchange.top, width: WIDE.exchange.width }}
    >
      <ExchangeTags />
    </div>
    <BoardTile box={WIDE.strategy} id="strategy" className="flex items-center gap-3 px-3.5">
      <span className={ICON_SQUARE}>
        <ChartCandleIcon />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-field font-semibold">
          <bdi>{HOME_BOARD.strategy.title}</bdi>
        </span>
        <span className="text-small text-muted">{HOME_BOARD.strategy.text}</span>
      </span>
    </BoardTile>
    <BoardHub box={WIDE.hub} />
    {HOME_BOARD.targets.map((target, index) => {
      const box = WIDE.targets[index];
      const Icon = TARGET_ICON[target.id];
      if (box === undefined) return null;
      return (
        <BoardTile
          key={target.id}
          box={box}
          id={target.id}
          mine={target.id === 'mine'}
          className="flex items-center gap-3 px-3.5"
        >
          <span className={ICON_SQUARE}>
            <Icon />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="text-field font-semibold">{target.title}</span>
            <span className="text-small text-muted">{target.text}</span>
          </span>
        </BoardTile>
      );
    })}
  </>
);
