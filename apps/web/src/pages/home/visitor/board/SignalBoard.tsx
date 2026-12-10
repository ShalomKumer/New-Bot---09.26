import { homeBoardLabel } from '../../../../home/content.js';
import { supportedExchangeNames } from './ExchangeTag.js';
import { TALL, WIDE } from './boardLayout.js';
import { TallBoard } from './TallBoard.js';
import { WideBoard } from './WideBoard.js';

/**
 * The board that draws the way of a signal (docs/design/home.md, "The opening of 2026-12-10"): the strategy sends it, the site passes
 * it to every bot connected to the strategy, each to a sub-account of its own, and a bot in manual mode gets a proposal to approve.
 * It is one picture with one name (`role="img"`: what is inside it is part of the picture, so the name carries every word, the
 * exchange included) drawn twice, wide from 1024 px and tall below it; the browser shows one. It is made of the site's own shapes:
 * no logo, no other company's mark, and not Or. The words are `HOME_BOARD`'s; the exchanges are the ones wired up today.
 */
export const SignalBoard = () => {
  const label = homeBoardLabel(supportedExchangeNames());

  return (
    <>
      <figure
        role="img"
        aria-label={label}
        data-board="wide"
        style={{ width: WIDE.width, height: WIDE.height }}
        className="relative mx-auto hidden min-[1024px]:block"
      >
        <WideBoard />
      </figure>
      <figure
        role="img"
        aria-label={label}
        data-board="tall"
        style={{ width: TALL.width, height: TALL.height }}
        className="relative mx-auto min-[1024px]:hidden"
      >
        <TallBoard />
      </figure>
    </>
  );
};
