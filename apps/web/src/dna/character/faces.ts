/**
 * What Or's face says. The page chooses it from what happened (docs/design.md, "The character": it responds to the event, never to
 * money). `searching` is the sad face of a page that is not there, the eyes looking around once; `thinking` is the face of a check
 * that is running, the eyes up at three dots (docs/design/system-pages.md, rule 2).
 */
export type Mood = 'calm' | 'happy' | 'cheer' | 'sad' | 'searching' | 'thinking';

/** The one-time movement that goes with a mood changing: a small hop, two hops with sparks, a small sink. */
export type Reaction = 'hop' | 'cheer' | 'droop';

/** The drawing of a face, as the path data of the drawing in `docs/design/mascot.svg` (a 200 by 240 box). */
export interface Face {
  /** The left and the right brow. */
  readonly brows: readonly [string, string];
  /** The mouth, a line. */
  readonly mouth: string;
  /** Dots, or arcs bent upward (the eyes of a person who is smiling). */
  readonly eyes: 'dots' | 'smiling';
}

export const FACES: Readonly<Record<Mood, Face>> = {
  // As drawn: brows a little arched, a small smile.
  calm: {
    brows: ['M80 99 C85 96 90 96 94 98', 'M106 98 C110 96 115 96 120 99'],
    mouth: 'M94 134 C98 137 103 137 107 134',
    eyes: 'dots',
  },
  // A smile, the brows a little higher.
  happy: {
    brows: ['M80 97 C85 94 90 94 94 96', 'M106 96 C110 94 115 94 120 97'],
    mouth: 'M90 132 C96 141 105 141 111 132',
    eyes: 'dots',
  },
  // The eyes smile and the mouth is wide.
  cheer: {
    brows: ['M80 95 C85 92 90 92 94 94', 'M106 94 C110 92 115 92 120 95'],
    mouth: 'M88 131 C95 145 106 145 113 131',
    eyes: 'smiling',
  },
  // Brows raised in the middle, the mouth turned down.
  sad: {
    brows: ['M80 101 C85 100 90 97 94 93', 'M106 93 C110 97 115 100 120 101'],
    mouth: 'M94 139 C98 134 103 134 107 139',
    eyes: 'dots',
  },
  // The sad face of a page that is not there: the same brows and mouth, and the eyes (not the face) are what moves.
  searching: {
    brows: ['M80 101 C85 100 90 97 94 93', 'M106 93 C110 97 115 100 120 101'],
    mouth: 'M94 139 C98 134 103 134 107 139',
    eyes: 'dots',
  },
  // Calm brows, one a little higher, and a flat, small mouth: it is working something out.
  thinking: {
    brows: ['M80 99 C85 96 90 96 94 98', 'M106 94 C110 92 115 92 120 95'],
    mouth: 'M95 136 C99 136 103 136 107 135',
    eyes: 'dots',
  },
};

/** Where the eyes look while Or is thinking: up and toward the dots, whatever is in focus. */
export const THINKING_GAZE = { x: 3, y: -3 } as const;

/** The white blob the large pose sits on; the card hides its lower edge. */
export const BLOB = 'M30 140 C22 100 30 52 62 30 C92 10 142 14 164 44 C186 74 182 112 176 140 Z';

/** The radius of a dot of a thought. */
export const THOUGHT_DOT_RADIUS = 3.4;

/**
 * The three dots of a thought, rising away from the head: where each is, in the large pose's drawing. They are the dark fixed ink, so
 * they must lie on the white blob (in the dark theme the page behind it is dark too) and clear of the candle's outline.
 */
export const THOUGHT_DOTS = [
  [141, 64],
  [149, 55],
  [157, 46],
] as const;

/** Where the two eyes are, as drawn. */
export const EYE_CENTRES = [
  [88, 113],
  [112, 113],
] as const;

/** The eyes of a person who smiles: an arc bent upward over each eye. */
export const SMILING_EYES: readonly [string, string] = [
  'M82 116 C85 108 91 108 94 116',
  'M106 116 C109 108 115 108 118 116',
];

/** The eyes shut (for a password, a code): a short curve under each eye's place, the lid. */
export const SHUT_EYES: readonly [string, string] = [
  'M82 113 C85 118 91 118 94 113',
  'M106 113 C109 118 115 118 118 113',
];

/** The movement that goes with a face the moment it appears; none for the calm one. */
export const reactionOf = (mood: Mood): Reaction | null =>
  mood === 'happy' ? 'hop' : mood === 'cheer' ? 'cheer' : mood === 'sad' ? 'droop' : null;
