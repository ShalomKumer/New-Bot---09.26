import { EXCHANGE_NAMES, SUPPORTED_EXCHANGES, exchangeIdSchema } from '@app/shared';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HOME_BOARD } from '../../../../home/content.js';
import { SITE_NAME } from '../../../../lib/site.js';
import { renderApp } from '../../../../test/render.js';
import { TALL, WIDE } from './boardLayout.js';
import { SignalBoard } from './SignalBoard.js';

const renderBoard = () => renderApp(<SignalBoard />);

/** The two drawings of the same picture: jsdom has no layout, so both are in the page, and a browser shows one of them. */
const figures = () => {
  const [wide, tall] = screen.getAllByRole('img', { name: /הדרך של איתות/ });
  if (wide === undefined || tall === undefined) throw new Error('the board has two drawings');
  return { wide, tall };
};

describe('SignalBoard (docs/design/home.md, "The opening of 2026-12-10")', () => {
  it('draws the same picture twice, wide from 1024 px and tall below it, so a browser shows one', () => {
    renderBoard();

    expect(screen.getAllByRole('img', { name: /הדרך של איתות/ })).toHaveLength(2);
    const { wide, tall } = figures();
    expect(wide).toHaveClass('hidden', 'min-[1024px]:block');
    expect(tall).toHaveClass('min-[1024px]:hidden');
    expect(tall).not.toHaveClass('hidden');
  });

  it('gives each drawing one name, a sentence, and the exchanges that are wired up today are in it', () => {
    renderBoard();
    const { wide, tall } = figures();

    expect(wide.getAttribute('aria-label')).toBe(tall.getAttribute('aria-label'));
    const label = wide.getAttribute('aria-label') ?? '';
    for (const id of SUPPORTED_EXCHANGES) expect(label).toContain(EXCHANGE_NAMES[id]);
    // An exchange that is in the enum but not wired up is not offered by the start path, so the picture does not name it (H1).
    for (const id of exchangeIdSchema.options) {
      if (!SUPPORTED_EXCHANGES.includes(id)) expect(label).not.toContain(EXCHANGE_NAMES[id]);
    }
    expect(label).toContain('מסחר ידני');
  });

  it.each(['wide', 'tall'] as const)(
    'shows the exchange’s name in the %s drawing, as a tag',
    (which) => {
      renderBoard();
      const figure = figures()[which];

      for (const id of SUPPORTED_EXCHANGES) {
        expect(within(figure).getByText(EXCHANGE_NAMES[id])).toBeInTheDocument();
      }
      for (const id of exchangeIdSchema.options) {
        if (!SUPPORTED_EXCHANGES.includes(id)) {
          expect(within(figure).queryByText(EXCHANGE_NAMES[id])).not.toBeInTheDocument();
        }
      }
    },
  );

  it.each(['wide', 'tall'] as const)(
    'puts the strategy, the site and the four bots in the %s drawing',
    (which) => {
      renderBoard();
      const figure = within(figures()[which]);

      expect(figure.getByText(HOME_BOARD.strategy.title)).toBeInTheDocument();
      expect(figure.getByText(SITE_NAME)).toBeInTheDocument();
      expect(figure.getByText(HOME_BOARD.signal)).toBeInTheDocument();
      for (const target of HOME_BOARD.targets) {
        // The wide tiles say who they are and what they have; the tall ones, a word under a square tile.
        expect(
          figure.getAllByText(which === 'wide' ? target.title : target.short).length,
        ).toBeGreaterThan(0);
      }
      if (which === 'wide') {
        expect(figure.getAllByText('תת-חשבון משלו')).toHaveLength(3);
        expect(figure.getByText('מקבל הצעה לאישור')).toBeInTheDocument();
      } else {
        expect(figure.getByText(HOME_BOARD.note, { exact: false })).toBeInTheDocument();
      }
    },
  );

  it('marks the bot of the person reading in the brand colour, and no other', () => {
    renderBoard();
    const { wide } = figures();

    const mine = wide.querySelectorAll('[data-board-tile="mine"]');
    expect(mine).toHaveLength(1);
    expect(mine[0]).toHaveClass('border-brand');
    for (const id of ['other-first', 'other-second', 'manual']) {
      expect(wide.querySelector(`[data-board-tile="${id}"]`)).not.toHaveClass('border-brand');
    }
  });

  it('draws the wires from the layout: one from the strategy and one to each bot, every arrow head its own marker', () => {
    const { container } = renderBoard();

    const svgs = container.querySelectorAll('svg[data-board-wires]');
    expect(svgs).toHaveLength(2);
    for (const [svg, shape] of [
      [svgs[0], WIDE],
      [svgs[1], TALL],
    ] as const) {
      expect(svg).toHaveAttribute('aria-hidden', 'true');
      expect(svg).toHaveAttribute('viewBox', `0 0 ${shape.width} ${shape.height}`);
      const paths = [...(svg?.querySelectorAll('path[marker-end]') ?? [])];
      expect(paths.map((path) => path.getAttribute('d'))).toEqual([
        shape.signalWire,
        ...shape.targets.map((target) => target.wire),
      ]);
    }
    // Two drawings in one page: the arrow head of one must not be the other's, or hiding one would take it away from the other.
    const markers = [...container.querySelectorAll('marker')].map((marker) => marker.id);
    expect(markers).toHaveLength(2);
    expect(new Set(markers).size).toBe(2);
    for (const path of container.querySelectorAll('path[marker-end]')) {
      const used = /url\(#(.+)\)/.exec(path.getAttribute('marker-end') ?? '')?.[1];
      expect(markers).toContain(used);
    }
  });

  it('sizes each drawing to its layout’s box, and places every tile from it', () => {
    renderBoard();
    const { wide, tall } = figures();

    expect(wide.style.width).toBe(`${WIDE.width}px`);
    expect(wide.style.height).toBe(`${WIDE.height}px`);
    expect(tall.style.width).toBe(`${TALL.width}px`);
    const hub = wide.querySelector<HTMLElement>('[data-board-hub]');
    expect(hub?.style.left).toBe(`${WIDE.hub.left}px`);
    expect(hub?.style.top).toBe(`${WIDE.hub.top}px`);
    const first = wide.querySelector<HTMLElement>('[data-board-tile="mine"]');
    expect(first?.style.left).toBe(`${WIDE.targets[0]?.left}px`);
  });

  it('uses no colour of its own: the wires and the tiles take the tokens, never a hex', () => {
    const { container } = renderBoard();

    expect(container.innerHTML).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(container.innerHTML).not.toMatch(/\b(rgb|hsl)a?\(/i);
  });

  it('is decoration with words: nothing in it takes the focus, and no list, link or button is hidden inside the image', () => {
    const { container } = renderBoard();

    expect(container.querySelectorAll('a, button, input, [tabindex]')).toHaveLength(0);
  });
});
