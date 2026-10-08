import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnnouncerProvider, useAnnounce } from './AnnouncerContext.js';

const Speaker = ({ text }: { readonly text: string }) => {
  const announce = useAnnounce();
  return (
    <button type="button" onClick={() => announce(text)}>
      דבר
    </button>
  );
};

const region = () => document.querySelector('[aria-live]');

describe('AnnouncerProvider', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps one polite, atomic live region, empty until something is announced', () => {
    render(
      <AnnouncerProvider>
        <Speaker text="נשמר" />
      </AnnouncerProvider>,
    );

    expect(document.querySelectorAll('[aria-live]')).toHaveLength(1);
    expect(region()).toHaveAttribute('aria-live', 'polite');
    expect(region()).toHaveAttribute('aria-atomic', 'true');
    expect(region()).toBeEmptyDOMElement();
  });

  it('puts the message in the region', () => {
    render(
      <AnnouncerProvider>
        <Speaker text="השם נשמר" />
      </AnnouncerProvider>,
    );

    act(() => screen.getByRole('button', { name: 'דבר' }).click());

    expect(region()).toHaveTextContent('השם נשמר');
  });

  it('makes the same message differ the second time, so it is spoken again', () => {
    render(
      <AnnouncerProvider>
        <Speaker text="הועתק" />
      </AnnouncerProvider>,
    );
    const speak = () => act(() => screen.getByRole('button', { name: 'דבר' }).click());

    speak();
    const first = region()?.textContent;
    speak();
    const second = region()?.textContent;

    expect(first).not.toBe(second);
    expect(first?.trim()).toBe('הועתק');
    expect(second?.trim()).toBe('הועתק');
  });

  it('clears the words after a while, so they are not left in the page', () => {
    vi.useFakeTimers();
    render(
      <AnnouncerProvider>
        <Speaker text="הבוט הופעל" />
      </AnnouncerProvider>,
    );

    act(() => screen.getByRole('button', { name: 'דבר' }).click());
    expect(region()).toHaveTextContent('הבוט הופעל');

    act(() => vi.advanceTimersByTime(5000));

    expect(region()?.textContent).toBe('');
  });

  it('throws outside a provider, rather than silently saying nothing', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Speaker text="x" />)).toThrow(
      'useAnnounce must be used within an AnnouncerProvider',
    );
    spy.mockRestore();
  });
});
