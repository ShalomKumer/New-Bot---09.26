import { describe, expect, it } from 'vitest';
import { TALL, WIDE, WIRE_GAP, wireEnds, type Box, type BoardShape } from './boardLayout.js';

const SHAPES: readonly [string, BoardShape][] = [
  ['wide', WIDE],
  ['tall', TALL],
];

const inside = (box: Box, shape: BoardShape) =>
  box.left >= 0 &&
  box.top >= 0 &&
  box.left + box.width <= shape.width &&
  box.top + box.height <= shape.height;

const centre = (box: Box) => [box.left + box.width / 2, box.top + box.height / 2] as const;

describe('the layout of the board (docs/design/home.md, "The opening of 2026-12-10")', () => {
  it('draws the wide board in a box that fits the page’s column from 1024 px, and never scales it', () => {
    // `PageShell`'s main is 1024 px with 16 px on each side: 992 px of room at the width where the wide board starts.
    expect(WIDE.width).toBeLessThanOrEqual(992);
    // ...and the tall one fits a 320 px screen: 16 px of the page on each side leaves 288.
    expect(TALL.width).toBeLessThanOrEqual(288);
  });

  it.each(SHAPES)('keeps every box of the %s board inside it', (_name, shape) => {
    for (const box of [shape.strategy, shape.hub, ...shape.targets]) {
      expect(inside(box, shape), JSON.stringify(box)).toBe(true);
    }
  });

  it.each(SHAPES)('has four bots in %s, none on top of another', (_name, shape) => {
    expect(shape.targets).toHaveLength(4);
    const boxes = [shape.strategy, shape.hub, ...shape.targets];
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        const apart =
          a.left + a.width <= b.left ||
          b.left + b.width <= a.left ||
          a.top + a.height <= b.top ||
          b.top + b.height <= a.top;
        expect(apart, `${JSON.stringify(a)} and ${JSON.stringify(b)}`).toBe(true);
      }
    }
  });

  it('draws the wide wires from the site’s left edge to the middle of each tile’s right edge, stopping short of it', () => {
    for (const target of WIDE.targets) {
      const { start, end } = wireEnds(target.wire);
      // The wire leaves the site a few px outside its left edge, at a height that is on the edge...
      expect(Math.abs(start[0] - (WIDE.hub.left - 4))).toBeLessThanOrEqual(2);
      expect(start[1]).toBeGreaterThanOrEqual(WIDE.hub.top);
      expect(start[1]).toBeLessThanOrEqual(WIDE.hub.top + WIDE.hub.height);
      // ...and ends WIRE_GAP px from the tile's right edge, level with its middle.
      expect(Math.abs(end[0] - (target.left + target.width + WIRE_GAP))).toBeLessThanOrEqual(1);
      expect(Math.abs(end[1] - centre(target)[1])).toBeLessThanOrEqual(1);
    }
  });

  it('draws the tall wires from the site’s bottom edge to the middle of each tile’s top edge, stopping short of it', () => {
    for (const target of TALL.targets) {
      const { start, end } = wireEnds(target.wire);
      expect(Math.abs(start[1] - (TALL.hub.top + TALL.hub.height))).toBeLessThanOrEqual(8);
      expect(start[0]).toBeGreaterThanOrEqual(TALL.hub.left);
      expect(start[0]).toBeLessThanOrEqual(TALL.hub.left + TALL.hub.width);
      expect(Math.abs(end[1] - (target.top - WIRE_GAP))).toBeLessThanOrEqual(1);
      expect(Math.abs(end[0] - centre(target)[0])).toBeLessThanOrEqual(1);
    }
  });

  it.each(SHAPES)('draws the %s signal wire from the strategy to the site', (_name, shape) => {
    const { start, end } = wireEnds(shape.signalWire);
    const strategy = shape.strategy;
    const hub = shape.hub;
    // It starts at the strategy's edge facing the site and ends at the site's edge facing the strategy, a few px short of both.
    if (shape === WIDE) {
      expect(Math.abs(start[0] - (strategy.left - 4))).toBeLessThanOrEqual(2);
      expect(Math.abs(end[0] - (hub.left + hub.width + 10))).toBeLessThanOrEqual(2);
    } else {
      expect(Math.abs(start[1] - (strategy.top + strategy.height + 50))).toBeLessThanOrEqual(2);
      expect(Math.abs(end[1] - (hub.top - 8))).toBeLessThanOrEqual(1);
    }
    expect(start).not.toEqual(end);
  });

  it('refuses a path that is not made of numbers', () => {
    expect(() => wireEnds('M C')).toThrow(/not a path/);
  });
});
