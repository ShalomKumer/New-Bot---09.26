import { describe, expect, it } from 'vitest';
import { gazeToward, isSecretField, isTextEntry, MAX_GAZE, type Box } from './gaze.js';

const or: Box = { left: 400, top: 0, width: 288, height: 202 };
const fieldAt = (left: number, top = 260): Box => ({ left, top, width: 300, height: 50 });

/** An input made the way a page makes one. */
const input = (attributes: Record<string, string>): HTMLInputElement => {
  const element = document.createElement('input');
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
};

describe('where Or looks (gazeToward)', () => {
  it('looks a little down at a field right below it, and not sideways', () => {
    const gaze = gazeToward(or, fieldAt(394), 0.5, false);

    expect(gaze.x).toBeCloseTo(0, 5);
    expect(gaze.y).toBeGreaterThan(0);
  });

  it('turns toward a field that is off to one side, farther for a farther one', () => {
    const left = gazeToward(or, fieldAt(100), 0.5, false);
    const farLeft = gazeToward(or, fieldAt(-300), 0.5, false);
    const right = gazeToward(or, fieldAt(800), 0.5, false);

    expect(left.x).toBeLessThan(0);
    expect(farLeft.x).toBeLessThan(left.x);
    expect(right.x).toBeGreaterThan(0);
  });

  it('never moves a pupil farther than the drawing allows, however far the field is', () => {
    for (const far of [-5000, 5000]) {
      for (const progress of [0, 1]) {
        const gaze = gazeToward(or, fieldAt(far, 9000), progress, false);

        expect(Math.abs(gaze.x)).toBeLessThanOrEqual(MAX_GAZE.x);
        expect(Math.abs(gaze.y)).toBeLessThanOrEqual(MAX_GAZE.y);
      }
    }
  });

  it('follows the typing along the field, the other way in a right-to-left one', () => {
    const start = gazeToward(or, fieldAt(394), 0, false);
    const end = gazeToward(or, fieldAt(394), 1, false);
    const rtlStart = gazeToward(or, fieldAt(394), 0, true);
    const rtlEnd = gazeToward(or, fieldAt(394), 1, true);

    expect(end.x).toBeGreaterThan(start.x);
    expect(rtlEnd.x).toBeLessThan(rtlStart.x);
  });

  it('holds at the end of the field for a line longer than it', () => {
    expect(gazeToward(or, fieldAt(394), 7, false)).toEqual(gazeToward(or, fieldAt(394), 1, false));
    expect(gazeToward(or, fieldAt(394), -3, false)).toEqual(gazeToward(or, fieldAt(394), 0, false));
  });
});

describe('what Or must not look at (isSecretField)', () => {
  it.each([
    ['a password field', { type: 'password' }],
    [
      'a password that was revealed (its type is text, but it says what it is)',
      { type: 'text', autocomplete: 'current-password' },
    ],
    ['a new password', { type: 'text', autocomplete: 'new-password' }],
    ['the code of an authenticator app', { type: 'text', autocomplete: 'one-time-code' }],
    [
      'a backup code (autocomplete is off, the name says it)',
      { type: 'text', autocomplete: 'off', name: 'twoFactorCode' },
    ],
    ['a field a page marks', { type: 'text', 'data-secret': 'true' }],
  ])('is shut for %s', (_name, attributes) => {
    expect(isSecretField(input(attributes))).toBe(true);
  });

  it.each([
    ['an email', { type: 'email', autocomplete: 'email' }],
    ['a name', { type: 'text', autocomplete: 'name' }],
    ['a search box', { type: 'search' }],
    ['a box to tick', { type: 'checkbox' }],
  ])('looks at %s', (_name, attributes) => {
    expect(isSecretField(input(attributes))).toBe(false);
  });

  it('knows a button, a link and a heading are not fields', () => {
    for (const tag of ['button', 'a', 'h1', 'div']) {
      expect(isSecretField(document.createElement(tag))).toBe(false);
    }
  });

  it('does not take "password" in the middle of a word for a secret', () => {
    expect(isSecretField(input({ type: 'text', autocomplete: 'no-current-passwordless' }))).toBe(
      false,
    );
  });
});

describe('where words are typed (isTextEntry)', () => {
  it('is a text box, an email box and a text area, and not a box to tick, a button or a select', () => {
    expect(isTextEntry(input({ type: 'text' }))).toBe(true);
    expect(isTextEntry(input({ type: 'email' }))).toBe(true);
    expect(isTextEntry(document.createElement('textarea'))).toBe(true);
    expect(isTextEntry(input({ type: 'checkbox' }))).toBe(false);
    expect(isTextEntry(input({ type: 'radio' }))).toBe(false);
    expect(isTextEntry(document.createElement('select'))).toBe(false);
    expect(isTextEntry(document.createElement('button'))).toBe(false);
  });
});
