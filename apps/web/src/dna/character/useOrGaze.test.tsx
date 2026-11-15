import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useOrGaze } from './useOrGaze.js';

// Plain DOM, not rendered by React: React keeps its own bookkeeping of what a field holds and reads it on every input, which would
// look, to a spy, like the eyes reading a password.
let scope: HTMLDivElement;
let orBox: HTMLDivElement;

const field = (attributes: Record<string, string>): HTMLInputElement => {
  const element = document.createElement('input');
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  scope.append(element);
  return element;
};

const focus = (element: HTMLElement) => act(() => element.focus());
const typeInto = (element: HTMLInputElement, text: string) =>
  act(() => {
    element.value = text;
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });

beforeEach(() => {
  scope = document.createElement('div');
  orBox = document.createElement('div');
  scope.append(orBox);
  document.body.append(scope);
});

afterEach(() => {
  scope.remove();
  vi.unstubAllGlobals();
});

describe('useOrGaze', () => {
  it('starts looking straight ahead with the eyes open', () => {
    const { result } = renderHook(() => useOrGaze({ current: scope }, { current: orBox }));

    expect(result.current).toEqual({ gaze: { x: 0, y: 0 }, shut: false, blinks: 0 });
  });

  it('shuts for a password and never reads what it holds, however much is typed', () => {
    const { result } = renderHook(() => useOrGaze({ current: scope }, { current: orBox }));
    const password = field({ type: 'password', autocomplete: 'current-password' });
    const reads = vi.fn(() => 'hunter2');
    Object.defineProperty(password, 'value', {
      get: reads,
      set: () => undefined,
      configurable: true,
    });

    focus(password);
    act(() => {
      password.dispatchEvent(new Event('input', { bubbles: true }));
      password.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(result.current.shut).toBe(true);
    expect(result.current.gaze).toEqual({ x: 0, y: 0 });
    expect(reads).not.toHaveBeenCalled();
  });

  it('reads how long a line in a text field is, so the eyes can follow it, but only for a field that is not a secret', () => {
    const { result } = renderHook(() => useOrGaze({ current: scope }, { current: orBox }));
    const email = field({ type: 'email' });
    vi.spyOn(orBox, 'getBoundingClientRect').mockReturnValue({
      left: 400,
      top: 0,
      width: 288,
      height: 202,
    } as DOMRect);
    vi.spyOn(email, 'getBoundingClientRect').mockReturnValue({
      left: 394,
      top: 300,
      width: 300,
      height: 50,
    } as DOMRect);

    focus(email);
    const before = result.current.gaze.x;
    typeInto(email, 'someone@example.com');

    expect(result.current.gaze.x).toBeGreaterThan(before);
  });

  it('counts a blink for each move to another place and none for typing in the same one', () => {
    const { result } = renderHook(() => useOrGaze({ current: scope }, { current: orBox }));
    const email = field({ type: 'email' });
    const other = field({ type: 'text' });

    focus(email);
    expect(result.current.blinks).toBe(1);
    typeInto(email, 'a');
    typeInto(email, 'ab');
    expect(result.current.blinks).toBe(1);
    focus(other);
    expect(result.current.blinks).toBe(2);
  });

  it('opens its eyes and looks straight when the focus leaves the card, and keeps the count', () => {
    const { result } = renderHook(() => useOrGaze({ current: scope }, { current: orBox }));
    const password = field({ type: 'password' });
    const outside = document.createElement('button');
    document.body.append(outside);

    focus(password);
    expect(result.current.shut).toBe(true);
    focus(outside);

    expect(result.current).toEqual({ gaze: { x: 0, y: 0 }, shut: false, blinks: 1 });
    outside.remove();
  });

  it('takes the listeners off when it goes, so a card that is gone is not looked at', () => {
    const remove = vi.spyOn(scope, 'removeEventListener');
    const { unmount } = renderHook(() => useOrGaze({ current: scope }, { current: orBox }));

    unmount();

    expect(remove.mock.calls.map(([type]) => type).sort()).toEqual([
      'focusin',
      'focusout',
      'input',
    ]);
  });

  it('does nothing, and fails nothing, when there is no card yet', () => {
    const { result } = renderHook(() => useOrGaze({ current: null }, { current: null }));

    expect(result.current.shut).toBe(false);
  });

  it('shuts its eyes for a secret that took the focus before it was listening (an autoFocus), and not for another field', async () => {
    const code = field({ type: 'text', name: 'twoFactorCode', autocomplete: 'one-time-code' });
    code.focus();

    const { result } = renderHook(() => useOrGaze({ current: scope }, { current: orBox }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.shut).toBe(true);
  });

  it('looks straight, with its eyes open, when what had the focus on arrival is not a field to look at', async () => {
    const button = document.createElement('button');
    scope.append(button);
    button.focus();

    const { result } = renderHook(() => useOrGaze({ current: scope }, { current: orBox }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current).toEqual({ gaze: { x: 0, y: 0 }, shut: false, blinks: 0 });
  });

  it('does not take the focus outside the card for something to look at', async () => {
    const outside = document.createElement('input');
    outside.type = 'password';
    document.body.append(outside);
    outside.focus();

    const { result } = renderHook(() => useOrGaze({ current: scope }, { current: orBox }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.shut).toBe(false);
    outside.remove();
  });
});
