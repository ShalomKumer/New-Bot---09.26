import { useRef, type RefObject } from 'react';
import { THINKING_GAZE, type Mood } from './faces.js';
import { OrDrawing } from './OrDrawing.js';
import { useOrGaze } from './useOrGaze.js';
import { useOrReaction } from './useOrReaction.js';

export interface OrPeekProps {
  /** The card Or peeks over: the focus inside it is where Or looks. */
  readonly scope: RefObject<HTMLElement | null>;
  /** What the page says right now: calm (the default), a smile, a cheer, sad, searching (a page that is not there) or thinking (a check that is running). */
  readonly mood?: Mood;
  /** Changes when the same thing happens again (a second failed try), so the movement plays again. */
  readonly pulse?: string | number;
  /** Raised by the page to make Or hop once (a form opening). */
  readonly hop?: number;
}

/**
 * Or peeking over the top edge of a card, at its end: its head above, the rest behind the card, on a white blob in both themes
 * (docs/design.md, "The character"). 288 px wide and 202 px above the card, 240 and 168 on a narrow screen. Its eyes follow
 * the field in focus and shut for a secret; it moves for two seconds when the page arrives and then rests, and after that only
 * for what the person does (WCAG 2.2.2). It is placed absolutely: the card is its positioned parent.
 */
export const OrPeek = ({ scope, mood = 'calm', pulse, hop }: OrPeekProps) => {
  const or = useRef<HTMLDivElement>(null);
  const eyes = useOrGaze(scope, or);
  const reaction = useOrReaction(mood, pulse, hop);

  return (
    <div
      ref={or}
      aria-hidden="true"
      data-or="peek"
      data-mood={mood}
      data-shut={eyes.shut}
      className="pointer-events-none absolute bottom-full end-8 w-60 select-none min-[480px]:w-72"
    >
      <OrDrawing
        variant="peek"
        mood={mood}
        shut={eyes.shut}
        gaze={mood === 'thinking' ? THINKING_GAZE : eyes.gaze}
        blinks={eyes.blinks}
        reaction={reaction}
      />
    </div>
  );
};
