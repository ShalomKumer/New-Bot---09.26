import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OrMark } from './OrMark.js';

describe('OrMark', () => {
  it('is decoration beside the name of the site: hidden from assistive technology, with no text and nothing to focus', () => {
    const { container } = render(<OrMark />);
    const mark = container.querySelector('[data-or="mark"]') as HTMLElement;

    expect(mark).toHaveAttribute('aria-hidden', 'true');
    expect(mark.textContent).toBe('');
    expect(mark.querySelector('title, desc, [tabindex], a, button')).toBeNull();
  });

  it('is 44 px wide (docs/design.md, "Size") and takes a class for where it sits', () => {
    const { container } = render(<OrMark className="me-2" />);

    expect(container.querySelector('[data-or="mark"]')).toHaveClass('w-11', 'shrink-0', 'me-2');
  });

  it('is bare, in the theme’s own colours: the mark tokens, the page-facing outline in ink, and no white blob, grain or movement', () => {
    const { container } = render(<OrMark />);
    const html = container.innerHTML;

    expect(html).toContain('fill-or-mark-fill');
    expect(html).toContain('fill-or-mark-shadow');
    expect(html).toContain('stroke-ink');
    expect(html).not.toContain('fill-paper');
    expect(container.querySelector('filter, [filter]')).toBeNull();
    expect(html).not.toMatch(/or-(arrive|eyes-arrive|hop|cheer|droop|sparks|pupils-)/);
  });

  it('is calm and still: open eyes, no movement of any kind to play', () => {
    const { container } = render(<OrMark />);

    expect(container.querySelector('[data-eyes="dots"]')).not.toBeNull();
    expect(container.querySelector('[data-reaction]')).toBeNull();
  });
});
