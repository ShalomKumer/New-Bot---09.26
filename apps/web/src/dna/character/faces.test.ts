import { describe, expect, it } from 'vitest';
import {
  BLOB,
  FACES,
  reactionOf,
  SHUT_EYES,
  SMILING_EYES,
  THINKING_GAZE,
  THOUGHT_DOT_RADIUS,
  THOUGHT_DOTS,
  type Mood,
} from './faces.js';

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

describe('the faces of the system pages (docs/design/system-pages.md, rule 2)', () => {
  it('searches with the sad face: the same brows and mouth, so the movement is what tells a missing page from a failure', () => {
    expect(FACES.searching).toEqual(FACES.sad);
  });

  it('thinks with a face of its own, a flat mouth that none of the other faces has', () => {
    const others = (['calm', 'happy', 'cheer', 'sad', 'searching'] as const).map(
      (mood) => FACES[mood].mouth,
    );

    expect(others).not.toContain(FACES.thinking.mouth);
    expect(FACES.thinking.eyes).toBe('dots');
  });

  it('looks up and toward the dots while thinking, which sit over the head, higher as they go', () => {
    expect(THINKING_GAZE.y).toBeLessThan(0);
    expect(THOUGHT_DOTS).toHaveLength(3);
    const heights = THOUGHT_DOTS.map(([, y]) => y);
    expect(heights).toEqual([...heights].sort((a, b) => b - a));
  });
});

/** The outline of the blob as a polygon: each cubic of its path sampled, so that a point can be asked whether it lies inside. */
const blobPolygon = (): [number, number][] => {
  const n = (BLOB.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const points: [number, number][] = [[n[0] as number, n[1] as number]];
  let [x0, y0] = points[0] as [number, number];
  for (let i = 2; i + 5 < n.length; i += 6) {
    const [x1, y1, x2, y2, x3, y3] = n.slice(i, i + 6) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    for (let t = 1; t <= 40; t++) {
      const u = t / 40;
      const a = (1 - u) ** 3;
      const b = 3 * (1 - u) ** 2 * u;
      const c = 3 * (1 - u) * u ** 2;
      const d = u ** 3;
      points.push([a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3]);
    }
    [x0, y0] = [x3, y3];
  }
  return points;
};

const inside = (
  point: readonly [number, number],
  polygon: readonly [number, number][],
): boolean => {
  let on = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i] as [number, number];
    const [xj, yj] = polygon[j] as [number, number];
    if (
      yi > point[1] !== yj > point[1] &&
      point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi
    )
      on = !on;
  }
  return on;
};

describe('the dots of a thought sit where they can be seen', () => {
  it('lie wholly on the white blob, because they are dark and the page behind the blob is dark in the dark theme', () => {
    const polygon = blobPolygon();

    for (const [cx, cy] of THOUGHT_DOTS) {
      for (let angle = 0; angle < 360; angle += 30) {
        const x = cx + THOUGHT_DOT_RADIUS * Math.cos((angle * Math.PI) / 180);
        const y = cy + THOUGHT_DOT_RADIUS * Math.sin((angle * Math.PI) / 180);
        expect([cx, cy, angle, inside([x, y], polygon)]).toEqual([cx, cy, angle, true]);
      }
    }
  });

  it('would be caught if one stood on the edge: a dot centred on the blob’s outline is not wholly inside', () => {
    const polygon = blobPolygon();

    expect(inside([164 + THOUGHT_DOT_RADIUS, 44], polygon)).toBe(false);
    expect(inside([164 - THOUGHT_DOT_RADIUS, 44], polygon)).toBe(true);
  });

  it('keep clear of the candle outline, which runs down the right side of the body at 133 with a line 3.5 wide', () => {
    for (const [cx] of THOUGHT_DOTS)
      expect(cx - THOUGHT_DOT_RADIUS).toBeGreaterThan(133 + 1.75 + 2);
  });

  it('are not on top of one another', () => {
    for (let i = 1; i < THOUGHT_DOTS.length; i++) {
      const [ax, ay] = THOUGHT_DOTS[i - 1] as readonly [number, number];
      const [bx, by] = THOUGHT_DOTS[i] as readonly [number, number];
      expect(Math.hypot(ax - bx, ay - by)).toBeGreaterThan(THOUGHT_DOT_RADIUS * 3);
    }
  });
});

describe('the movement that goes with a face (reactionOf)', () => {
  it('is a hop for a smile, two hops for a cheer, a sink for an error, and nothing for calm', () => {
    expect(reactionOf('happy')).toBe('hop');
    expect(reactionOf('cheer')).toBe('cheer');
    expect(reactionOf('sad')).toBe('droop');
    expect(reactionOf('calm')).toBeNull();
  });

  it('has none for searching and thinking: the eyes move there, not the body', () => {
    expect(reactionOf('searching')).toBeNull();
    expect(reactionOf('thinking')).toBeNull();
  });
});
