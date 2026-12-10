/**
 * Where everything sits on the board of the visitor's home page (docs/design/home.md, "The opening of 2026-12-10"): two drawings of the
 * same picture - the strategy's signal, the site, and the sub-account of each bot - one wide and one tall, in a box of their own with
 * pixel positions. A diagram is placed, not flowed: the wires are drawn from these numbers, so they live in one file with a test that
 * keeps every wire on its tile (`boardLayout.test.ts`). The positions are physical (`left`), like the tape of a sticker: a picture does
 * not know which way the page reads, and the signal always goes from the right to the left, the way the Hebrew eye does.
 */

/** A box on the board, in px from its top-left corner. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** A tile of a bot: its box, and the path of the wire that ends at it. */
export interface TargetPlace extends Box {
  readonly wire: string;
}

export interface BoardShape {
  /** The size of the board's box. */
  readonly width: number;
  readonly height: number;
  readonly strategy: Box;
  /** The wire from the strategy to the site. */
  readonly signalWire: string;
  /** Where the word on that wire sits. */
  readonly signalWord: { readonly left: number; readonly top: number };
  readonly hub: Box;
  /** The four tiles, in the order of `HOME_BOARD.targets`. */
  readonly targets: readonly TargetPlace[];
  /** Where the line that names the exchange sits. */
  readonly exchange: { readonly left: number; readonly top: number; readonly width: number };
}

/**
 * The wide drawing, from 1024 px (the page's column is 992 px there, so the board is 960 and never scaled): the strategy at the right
 * end, the site in the middle, the four bots in a column at the left end, the wires fanning out of the site's left edge.
 */
export const WIDE: BoardShape = {
  width: 960,
  height: 440,
  strategy: { left: 750, top: 160, width: 210, height: 120 },
  signalWire: 'M746 212 C700 150 644 150 590 204',
  signalWord: { left: 640, top: 128 },
  hub: { left: 380, top: 120, width: 200, height: 200 },
  targets: [
    { left: 0, top: 50, width: 232, height: 72, wire: 'M376 206 C330 120 290 86 240 86' },
    { left: 0, top: 145, width: 232, height: 72, wire: 'M376 214 C326 190 286 181 240 181' },
    { left: 0, top: 240, width: 232, height: 72, wire: 'M376 226 C326 252 286 276 240 276' },
    { left: 0, top: 335, width: 232, height: 72, wire: 'M376 234 C330 330 290 371 240 371' },
  ],
  exchange: { left: 0, top: 6, width: 232 },
};

/**
 * The tall drawing, below 1024 px: the strategy on top, the site under it, and the four bots in one row of square tiles, the first at
 * the right. It is 288 px wide, the room a 320 px screen leaves (the page's 16 px on each side), so nothing is scaled or squeezed and no
 * screen needs a sideways scroll (WCAG 1.4.10). The words under the tiles are short (`HOME_BOARD.targets[].short`).
 */
export const TALL: BoardShape = {
  width: 288,
  height: 510,
  strategy: { left: 108, top: 0, width: 72, height: 72 },
  signalWire: 'M144 122 C134 140 134 156 144 170',
  signalWord: { left: 158, top: 136 },
  hub: { left: 80, top: 178, width: 128, height: 128 },
  targets: [
    { left: 228, top: 370, width: 60, height: 60, wire: 'M158 312 C174 340 252 334 258 362' },
    { left: 152, top: 370, width: 60, height: 60, wire: 'M150 312 C156 336 178 340 182 362' },
    { left: 76, top: 370, width: 60, height: 60, wire: 'M138 312 C132 336 110 340 106 362' },
    { left: 0, top: 370, width: 60, height: 60, wire: 'M130 312 C114 340 36 334 30 362' },
  ],
  exchange: { left: 0, top: 476, width: 288 },
};

/** How far a wire stops short of the tile it ends at, so its arrow head is seen and not hidden under the tile's border. */
export const WIRE_GAP = 8;

/** The numbers of a path of one curve (`M x y C x1 y1 x2 y2 x y`): its first point and its last. */
export const wireEnds = (
  wire: string,
): { readonly start: readonly [number, number]; readonly end: readonly [number, number] } => {
  const numbers = (wire.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
  const [x0, y0] = numbers;
  const x1 = numbers[numbers.length - 2];
  const y1 = numbers[numbers.length - 1];
  if (x0 === undefined || y0 === undefined || x1 === undefined || y1 === undefined) {
    throw new Error(`not a path of one curve: ${wire}`);
  }
  return { start: [x0, y0], end: [x1, y1] };
};
