import { describe, expect, it } from 'vitest';
import { FACES, reactionOf, SHUT_EYES, SMILING_EYES, type Mood } from './faces.js';

const MOODS: readonly Mood[] = ['calm', 'happy', 'cheer', 'sad'];

describe('the faces of Or (docs/design/auth.md, rule 9)', () => {
  it('has a different mouth for each mood, so a face is told from another by more than a movement', () => {
    const mouths = MOODS.map((mood) => FACES[mood].mouth);

    expect(new Set(mouths).size).toBe(MOODS.length);
  });

  it('raises the brows in the middle when sad: the inner end of each is higher than its outer end', () => {
    // A brow is "M x y C ... x y": its outer end is where it starts on the left brow, and the inner end is where it ends.
    const endY = (path: string, which: 'start' | 'end'): number => {
      const numbers = (path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
      return which === 'start' ? (numbers[1] as number) : (numbers[numbers.length - 1] as number);
    };
    const [left, right] = FACES.sad.brows;
    const [calmLeft, calmRight] = FACES.calm.brows;

    // The left brow ends at the middle of the face, the right one starts there; smaller y is higher on the screen.
    expect(endY(left, 'end')).toBeLessThan(endY(left, 'start'));
    expect(endY(right, 'start')).toBeLessThan(endY(right, 'end'));
    // Calm is the other way round: the inner ends are not raised above the outer ones.
    expect(endY(calmLeft, 'end')).toBeGreaterThanOrEqual(endY(calmLeft, 'start') - 3);
    expect(endY(calmRight, 'start')).toBeGreaterThanOrEqual(endY(calmRight, 'end') - 3);
  });

  it('turns the mouth down when sad and up when happy: the middle of it is lower than its ends for a smile', () => {
    const numbers = (path: string) => (path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    const mouth = (mood: Mood) => numbers(FACES[mood].mouth);
    // "M x1 y1 C c1x c1y c2x c2y x2 y2": the first control point is below the start for a smile, above it for a frown.
    const bend = (mood: Mood) => (mouth(mood)[3] as number) - (mouth(mood)[1] as number);

    expect(bend('happy')).toBeGreaterThan(0);
    expect(bend('cheer')).toBeGreaterThan(0);
    expect(bend('sad')).toBeLessThan(0);
  });

  it('smiles with the eyes only in a cheer', () => {
    expect(MOODS.filter((mood) => FACES[mood].eyes === 'smiling')).toEqual(['cheer']);
  });

  it('draws shut eyes and smiling eyes as two different pairs of lines', () => {
    expect(SHUT_EYES).toHaveLength(2);
    expect(SMILING_EYES).toHaveLength(2);
    expect(SHUT_EYES[0]).not.toEqual(SMILING_EYES[0]);
  });
});

describe('the movement that goes with a face (reactionOf)', () => {
  it('is a hop for a smile, two hops for a cheer, a sink for an error, and nothing for calm', () => {
    expect(reactionOf('happy')).toBe('hop');
    expect(reactionOf('cheer')).toBe('cheer');
    expect(reactionOf('sad')).toBe('droop');
    expect(reactionOf('calm')).toBeNull();
  });
});
