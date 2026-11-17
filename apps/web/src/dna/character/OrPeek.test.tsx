import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FACES, type Mood } from './faces.js';
import { OrPeek } from './OrPeek.js';

/** A card the way a sign-in page makes one: Or over it, and the fields it looks at inside it. */
const Card = ({ mood, pulse, hop }: { mood?: Mood; pulse?: number; hop?: number }) => {
  const card = useRef<HTMLDivElement>(null);
  return (
    <div ref={card} className="relative">
      <OrPeek
        scope={card}
        {...(mood === undefined ? {} : { mood })}
        {...(pulse === undefined ? {} : { pulse })}
        {...(hop === undefined ? {} : { hop })}
      />
      <label>
        אימייל
        <input type="email" autoComplete="email" />
      </label>
      <label>
        סיסמה
        <input type="password" autoComplete="current-password" />
      </label>
      <label>
        קוד גיבוי
        <input type="text" name="twoFactorCode" autoComplete="off" />
      </label>
      <label>
        <input type="checkbox" /> אני מאשר
      </label>
      <button type="button">שליחה</button>
    </div>
  );
};

/** The part of a bounding box that the eyes read. */
const rect = (left: number, top: number, width: number, height: number): DOMRect =>
  ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
  }) as DOMRect;

const or = () => document.querySelector('[data-or="peek"]') as HTMLElement;
const eyes = () => or().querySelector('[data-eyes]') as Element;
const pupilsOf = () => or().querySelector('.or-pupils') as SVGGElement | null;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('OrPeek', () => {
  it('is decoration: hidden from assistive technology, with no name, no text and nothing to focus', () => {
    render(<Card />);

    expect(or()).toHaveAttribute('aria-hidden', 'true');
    expect(or().textContent).toBe('');
    expect(or().querySelector('title, desc, [tabindex], a, button')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('sits over the top edge of its card at the end, and lets a click through to what is under it', () => {
    render(<Card />);

    expect(or()).toHaveClass('absolute', 'bottom-full', 'end-8', 'pointer-events-none');
  });

  it('is 288 px wide, and 240 on a narrow screen', () => {
    render(<Card />);

    // The drawing's box is 200 by 140: at 288 px it stands 202 px above the card, at 240 px 168 (docs/design.md, "Size").
    expect(or()).toHaveClass('w-60', 'min-[480px]:w-72');
    expect(or().querySelector('svg')).toHaveAttribute('viewBox', '0 0 200 140');
  });

  it('wears the face of the mood the page gives it', () => {
    const { rerender } = render(<Card mood="calm" />);
    expect(or().innerHTML).toContain(FACES.calm.mouth);

    rerender(<Card mood="sad" />);

    expect(or()).toHaveAttribute('data-mood', 'sad');
    expect(or().innerHTML).toContain(FACES.sad.mouth);
    expect(or().innerHTML).not.toContain(FACES.calm.mouth);
  });

  it('hops for a smile, sinks for an error, and throws sparks only for a cheer', () => {
    const { rerender } = render(<Card mood="calm" />);
    expect(or().querySelector('[data-reaction]')).toBeNull();

    rerender(<Card mood="happy" />);
    expect(or().querySelector('[data-reaction="hop"]')).not.toBeNull();
    expect(or().querySelector('.or-sparks')).toBeNull();

    rerender(<Card mood="cheer" />);
    expect(or().querySelector('[data-reaction="cheer"]')).not.toBeNull();
    expect(or().querySelectorAll('.or-sparks path')).toHaveLength(5);

    rerender(<Card mood="sad" />);
    expect(or().querySelector('[data-reaction="droop"]')).not.toBeNull();
    expect(or().querySelector('.or-sparks')).toBeNull();
  });

  it('draws the animated element again when the same thing happens again, so that CSS plays it again', () => {
    const { rerender } = render(<Card mood="sad" pulse={1} />);
    const first = or().querySelector('[data-reaction]');

    rerender(<Card mood="sad" pulse={2} />);

    expect(or().querySelector('[data-reaction]')).not.toBe(first);
  });

  it('hops once with a calm face when the page raises the number', () => {
    const { rerender } = render(<Card hop={0} />);

    rerender(<Card hop={1} />);

    expect(or().querySelector('[data-reaction="hop"]')).not.toBeNull();
    expect(or()).toHaveAttribute('data-mood', 'calm');
  });

  describe('the eyes (docs/design/auth.md, rule 2)', () => {
    it('are open at the start, and look at the field in focus', async () => {
      render(<Card />);
      expect(eyes()).toHaveAttribute('data-eyes', 'dots');

      await userEvent.click(screen.getByLabelText('אימייל'));

      expect(or()).toHaveAttribute('data-shut', 'false');
      expect(eyes()).toHaveAttribute('data-eyes', 'dots');
    });

    it('shut for the password, and open again when the focus leaves it', async () => {
      render(<Card />);

      await userEvent.click(screen.getByLabelText('סיסמה'));
      expect(or()).toHaveAttribute('data-shut', 'true');
      expect(eyes()).toHaveAttribute('data-eyes', 'shut');
      expect(pupilsOf()).toBeNull();

      await userEvent.click(screen.getByLabelText('אימייל'));
      expect(or()).toHaveAttribute('data-shut', 'false');
      expect(pupilsOf()).not.toBeNull();
    });

    it('shut for a backup code too, which is a text field that says what it is by its name', async () => {
      render(<Card />);

      await userEvent.click(screen.getByLabelText('קוד גיבוי'));

      expect(or()).toHaveAttribute('data-shut', 'true');
    });

    it('look straight ahead at a box to tick, and at a button', async () => {
      render(<Card />);

      await userEvent.click(screen.getByRole('checkbox'));
      expect(or()).toHaveAttribute('data-shut', 'false');
      expect(pupilsOf()?.style.transform).toBe('translate(0px, 0px)');

      await userEvent.click(screen.getByRole('button', { name: 'שליחה' }));
      expect(pupilsOf()?.style.transform).toBe('translate(0px, 0px)');
    });

    it('turn toward a field below and to the side of it, and follow along as the person types', async () => {
      render(<Card />);
      const email = screen.getByLabelText('אימייל') as HTMLInputElement;
      vi.spyOn(or(), 'getBoundingClientRect').mockReturnValue(rect(400, 0, 288, 202));
      vi.spyOn(email, 'getBoundingClientRect').mockReturnValue(rect(40, 300, 300, 50));

      await userEvent.click(email);
      const shift = () =>
        Number(/translate\((-?[\d.]+)px/.exec(pupilsOf()?.style.transform ?? '')?.[1]);
      const atStart = shift();
      await userEvent.type(email, 'someone@example.com');

      expect(atStart).toBeLessThan(0);
      // The field is left to right (an email), so typing moves the eyes to the right of where they were.
      expect(shift()).toBeGreaterThan(atStart);
    });

    it('blink when the focus moves to another place, and not when the same field is typed in', async () => {
      render(<Card />);
      const email = screen.getByLabelText('אימייל');

      await userEvent.click(email);
      expect(or().querySelectorAll('.or-eyes-blink')).toHaveLength(1);
      await userEvent.type(email, 'a');
      expect(or().querySelectorAll('.or-eyes-blink')).toHaveLength(1);
      const first = or().querySelector('.or-eyes-blink');

      await userEvent.click(screen.getByRole('checkbox'));

      expect(or().querySelector('.or-eyes-blink')).not.toBe(first);
    });

    it('look straight and open when the focus leaves the card altogether', async () => {
      render(
        <>
          <Card />
          <button type="button">outside</button>
        </>,
      );

      await userEvent.click(screen.getByLabelText('סיסמה'));
      expect(or()).toHaveAttribute('data-shut', 'true');

      await userEvent.click(screen.getByRole('button', { name: 'outside' }));

      expect(or()).toHaveAttribute('data-shut', 'false');
    });

    it('do not move under reduced motion, and still shut for a password (a change of state, not motion)', async () => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query.includes('reduce'),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
      render(<Card />);
      const email = screen.getByLabelText('אימייל');
      vi.spyOn(or(), 'getBoundingClientRect').mockReturnValue(rect(400, 0, 288, 202));
      vi.spyOn(email, 'getBoundingClientRect').mockReturnValue(rect(40, 300, 300, 50));

      await userEvent.click(email);
      await userEvent.type(email, 'someone@example.com');
      expect(pupilsOf()?.style.transform).toBe('translate(0px, 0px)');

      await userEvent.click(screen.getByLabelText('סיסמה'));
      expect(or()).toHaveAttribute('data-shut', 'true');
    });
  });

  describe('the moods of the system pages (docs/design/system-pages.md)', () => {
    it('searches: the sad face, the eyes looking around once, and no sink', () => {
      render(<Card mood="searching" />);

      expect(or()).toHaveAttribute('data-mood', 'searching');
      expect(or().innerHTML).toContain(FACES.searching.mouth);
      expect(pupilsOf()).toHaveClass('or-look-around');
      expect(or().querySelector('[data-reaction]')).toBeNull();
    });

    it('does not look around in any other mood', () => {
      render(<Card mood="sad" />);

      expect(pupilsOf()).not.toHaveClass('or-look-around');
    });

    it('thinks: three dots over the head and the eyes turned up, wherever the focus is', async () => {
      render(<Card mood="thinking" />);

      expect(or().querySelectorAll('.or-thought circle')).toHaveLength(3);
      expect(pupilsOf()?.style.transform).toBe('translate(3px, -3px)');

      await userEvent.click(screen.getByLabelText('אימייל'));

      expect(pupilsOf()?.style.transform).toBe('translate(3px, -3px)');
    });

    it('has no dots in any other mood', () => {
      render(<Card mood="calm" />);

      expect(or().querySelector('.or-thought')).toBeNull();
    });

    it('is still decoration while it thinks: no text, no name, nothing to focus', () => {
      render(<Card mood="thinking" />);

      expect(or()).toHaveAttribute('aria-hidden', 'true');
      expect(or().textContent).toBe('');
      expect(or().querySelector('title, desc, [tabindex], a, button')).toBeNull();
    });
  });

  it('plays the two arrival blinks once: a later reaction does not bring them back', () => {
    const { rerender } = render(<Card mood="calm" />);
    expect(or().querySelector('.or-eyes-arrive')).not.toBeNull();

    rerender(<Card mood="sad" />);

    expect(or().querySelector('.or-eyes-arrive')).toBeNull();
  });
});
