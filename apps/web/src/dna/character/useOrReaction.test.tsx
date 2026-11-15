import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Mood } from './faces.js';
import { useOrReaction } from './useOrReaction.js';

interface Props {
  readonly mood: Mood;
  readonly pulse?: string | number;
  readonly hop?: number;
}

const render = (initial: Props) =>
  renderHook((props: Props) => useOrReaction(props.mood, props.pulse, props.hop), {
    initialProps: initial,
  });

describe('useOrReaction', () => {
  it('starts with the movement of the mood the page arrives in, and with none for calm', () => {
    expect(render({ mood: 'sad' }).result.current).toEqual({ kind: 'droop', count: 0 });
    expect(render({ mood: 'calm' }).result.current).toEqual({ kind: null, count: 0 });
  });

  it('moves when the mood changes: a hop for a smile, two hops for a cheer, a sink for an error', () => {
    const { result, rerender } = render({ mood: 'calm' });

    rerender({ mood: 'happy' });
    expect(result.current).toEqual({ kind: 'hop', count: 1 });
    rerender({ mood: 'cheer' });
    expect(result.current).toEqual({ kind: 'cheer', count: 2 });
    rerender({ mood: 'sad' });
    expect(result.current).toEqual({ kind: 'droop', count: 3 });
  });

  it('settles back to no movement when the page is calm again, and counts that too (the drawing is drawn again without it)', () => {
    const { result, rerender } = render({ mood: 'sad' });

    rerender({ mood: 'calm' });

    expect(result.current).toEqual({ kind: null, count: 1 });
  });

  it('does nothing for a render that changes none of the three', () => {
    const { result, rerender } = render({ mood: 'sad', pulse: 'a', hop: 1 });

    rerender({ mood: 'sad', pulse: 'a', hop: 1 });
    rerender({ mood: 'sad', pulse: 'a', hop: 1 });

    expect(result.current.count).toBe(0);
  });

  it('plays the same movement again when the same thing happens again (a second failed try)', () => {
    const { result, rerender } = render({ mood: 'sad', pulse: 'first' });

    rerender({ mood: 'sad', pulse: 'second' });

    expect(result.current).toEqual({ kind: 'droop', count: 1 });
  });

  it('hops once with the face it has when the page raises the number (a form opening)', () => {
    const { result, rerender } = render({ mood: 'calm', hop: 0 });

    rerender({ mood: 'calm', hop: 1 });

    expect(result.current).toEqual({ kind: 'hop', count: 1 });
  });

  it('lets the mood decide when the mood and the hop change together', () => {
    const { result, rerender } = render({ mood: 'calm', hop: 0 });

    rerender({ mood: 'sad', hop: 1 });

    expect(result.current.kind).toBe('droop');
  });

  it('plays nothing for a pulse while the page is calm', () => {
    const { result, rerender } = render({ mood: 'calm', pulse: 1 });

    rerender({ mood: 'calm', pulse: 2 });

    expect(result.current.kind).toBeNull();
  });
});
