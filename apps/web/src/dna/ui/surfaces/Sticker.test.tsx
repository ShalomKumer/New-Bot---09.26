import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Sticker } from './Sticker.js';

const sticker = (props: Parameters<typeof Sticker>[0] = {}) => {
  render(<Sticker data-testid="sticker" {...props} />);
  return screen.getByTestId('sticker');
};

describe('Sticker', () => {
  it('holds what it is given and takes a class', () => {
    render(
      <Sticker className="max-w-xs">
        <p>שלב ראשון</p>
      </Sticker>,
    );

    expect(screen.getByText('שלב ראשון').parentElement).toHaveClass('max-w-xs');
  });

  it('is borderless, tilted a little, and writes in the fixed dark ink', () => {
    const element = sticker();

    expect(element).toHaveClass(
      'rounded-sticker',
      'bg-butter',
      'text-fixed-ink',
      '-rotate-[1.2deg]',
      'shadow-(--sh-sticker)',
    );
    expect(element.className).not.toMatch(/(^|\s)border(\s|-)/);
  });

  // Measured in a browser: in dark a link on butter was 1.05:1 and the focus ring 1.4:1; on sky even a light-theme link was 4.08:1.
  it('writes everything in it in the fixed dark ink - the text, the links and the focus ring - whatever the theme', () => {
    const classes = sticker().className.split(' ');

    expect(classes).toContain('[--color-ink:var(--color-fixed-ink)]');
    expect(classes).toContain('[--color-link:var(--color-fixed-ink)]');
    // A secondary line in the theme's muted colour is 4.4:1 on butter in light and about 1.5:1 in dark.
    expect(classes).toContain('[--color-muted:var(--color-fixed-ink)]');
  });

  it('leans the other way on request: 1.2 degrees either way, the limit the user set for the home page’s cards', () => {
    const toTheEnd = sticker({ tilt: 'end' });

    expect(toTheEnd).toHaveClass('rotate-[1.2deg]');
    expect(toTheEnd).not.toHaveClass('-rotate-[1.2deg]');
  });

  it('straightens when the pointer is over it or the focus is inside, with the spring', () => {
    const element = sticker();

    expect(element).toHaveClass(
      'hover:rotate-0',
      'focus-within:rotate-0',
      'hover:translate-y-[-3px]',
      'focus-within:translate-y-[-3px]',
      'ease-spring',
      'duration-(--dur-slow)',
    );
  });

  it('has a strip of tape on top, placed with physical offsets so it does not mirror', () => {
    const classes = sticker().className.split(' ');

    expect(classes).toContain('before:left-[26px]');
    expect(classes).toContain('before:-top-[11px]');
    expect(classes.filter((c) => /inset-inline|before:(start|end)-/.test(c))).toEqual([]);
  });

  it.each([
    ['butter', 'bg-butter', 'before:bg-sky/80'],
    ['sky', 'bg-sky', 'before:bg-butter/80'],
    ['paper', 'bg-sticker-paper', 'before:bg-sky/80'],
  ] as const)('%s: the paper, and a tape that is not its own colour', (fill, paper, tape) => {
    expect(sticker({ fill })).toHaveClass(paper, tape);
  });

  // The paper of a sticker is the token of its own, not the white of Or's arch: the two differ in dark (docs/design/home.md, 2026-11-22).
  it('paper is not the arch’s white token, so that the two can differ in a theme', () => {
    expect(sticker({ fill: 'paper' })).not.toHaveClass('bg-paper');
  });
});
