import { useState } from 'react';
import { reactionOf, type Mood, type Reaction } from './faces.js';

/** The movement to play now and a count that changes each time it must play again (the drawing is keyed by it). */
export interface OrReaction {
  readonly kind: Reaction | null;
  readonly count: number;
}

/**
 * Or's one-time movement when what happened changes: a small hop for a smile, two hops with sparks for a full success, a small
 * sink for an error, nothing for calm. `pulse` is anything that changes when the same thing happens again (a second failed
 * try, a new message), so the movement plays again with the same face; `hop` is a number the page raises to make Or hop once
 * with the face it has (a form opening). The face itself is not here: it follows the mood for as long as the page holds it.
 */
export const useOrReaction = (mood: Mood, pulse?: string | number, hop?: number): OrReaction => {
  const [seen, setSeen] = useState({ mood, pulse, hop, kind: reactionOf(mood), count: 0 });

  // Settled while rendering, not in an effect: the new movement must be in the very render that shows the new face.
  if (seen.mood !== mood || seen.pulse !== pulse || seen.hop !== hop) {
    setSeen({
      mood,
      pulse,
      hop,
      kind: reactionOf(mood) ?? (seen.hop !== hop ? 'hop' : null),
      count: seen.count + 1,
    });
  }

  return { kind: seen.kind, count: seen.count };
};
