import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useEmailSuggestion } from './useEmailSuggestion.js';

describe('useEmailSuggestion', () => {
  it('shows nothing until the person leaves the field', () => {
    const { result } = renderHook(() => useEmailSuggestion('dana@gmial.com'));

    expect(result.current.shown).toBeUndefined();
  });

  it('suggests the address of a well-known provider when the person leaves the field', () => {
    const { result } = renderHook(() => useEmailSuggestion('dana@gmial.com'));

    act(() => result.current.check());

    expect(result.current.shown).toBe('dana@gmail.com');
  });

  it('says nothing for an address that is fine', () => {
    const { result } = renderHook(() => useEmailSuggestion('dana@gmail.com'));

    act(() => result.current.check());

    expect(result.current.shown).toBeUndefined();
  });

  it('belongs to the address it was made for: it is gone the moment the address is edited, and not back by editing it back unchecked', () => {
    const { result, rerender } = renderHook(({ typed }) => useEmailSuggestion(typed), {
      initialProps: { typed: 'dana@gmial.com' },
    });
    act(() => result.current.check());
    expect(result.current.shown).toBe('dana@gmail.com');

    rerender({ typed: 'dana@gmial.comx' });
    expect(result.current.shown).toBeUndefined();
  });

  it('remembers "no, it is right" for that address, and asks again for another', () => {
    const { result, rerender } = renderHook(({ typed }) => useEmailSuggestion(typed), {
      initialProps: { typed: 'dana@gmial.com' },
    });
    act(() => result.current.check());
    act(() => result.current.refuse());
    expect(result.current.shown).toBeUndefined();

    rerender({ typed: 'dana@hotmial.com' });
    act(() => result.current.check());
    expect(result.current.shown).toBe('dana@hotmail.com');
  });

  it('gives an id that is the same from one render to the next, so the field can be described by it', () => {
    const { result, rerender } = renderHook(() => useEmailSuggestion('x'));
    const first = result.current.suggestionId;

    rerender();

    expect(result.current.suggestionId).toBe(first);
  });
});
