import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { jumpToSection } from './jumpToSection.js';

afterEach(() => {
  vi.restoreAllMocks();
});

/** A link and, below it, the heading it names (focusable, like the page's section headings). */
const renderLink = (target: string) => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  const clicked: { prevented: boolean; jumped: boolean | null } = {
    prevented: false,
    jumped: null,
  };
  render(
    <>
      <a
        href="#section"
        onClick={(event) => {
          clicked.jumped = jumpToSection(event, target);
          clicked.prevented = event.defaultPrevented;
        }}
      >
        קישור
      </a>
      <h2 id="section" tabIndex={-1}>
        הכותרת
      </h2>
    </>,
  );
  return { scroll, clicked };
};

describe('jumpToSection', () => {
  it('scrolls the heading to the top, puts the focus on it, and stops the browser and the router from also moving', async () => {
    const { scroll, clicked } = renderLink('section');

    await userEvent.click(screen.getByRole('link', { name: 'קישור' }));

    expect(clicked).toEqual({ prevented: true, jumped: true });
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
    expect(screen.getByRole('heading', { name: 'הכותרת' })).toHaveFocus();
  });

  it('does nothing when the heading is not on the page, so the plain link does what it can', async () => {
    const { scroll, clicked } = renderLink('not-here');

    await userEvent.click(screen.getByRole('link', { name: 'קישור' }));

    expect(clicked).toEqual({ prevented: false, jumped: false });
    expect(scroll).not.toHaveBeenCalled();
  });

  it.each(['Control', 'Meta', 'Shift', 'Alt'])(
    'leaves a click with %s held to the browser: a new tab or window has its own meaning',
    async (modifier) => {
      const { scroll, clicked } = renderLink('section');
      // One user for the key and the click: a held key lives in the instance that pressed it.
      const user = userEvent.setup();

      await user.keyboard(`{${modifier}>}`);
      await user.click(screen.getByRole('link', { name: 'קישור' }));
      await user.keyboard(`{/${modifier}}`);

      expect(clicked).toEqual({ prevented: false, jumped: false });
      expect(scroll).not.toHaveBeenCalled();
    },
  );

  it('still moves the focus where the browser has no scrollIntoView (a test’s DOM)', async () => {
    renderLink('section');
    // @ts-expect-error - the case under test is a DOM that does not have the method at all.
    delete Element.prototype.scrollIntoView;

    await userEvent.click(screen.getByRole('link', { name: 'קישור' }));

    expect(screen.getByRole('heading', { name: 'הכותרת' })).toHaveFocus();
  });
});
