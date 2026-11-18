import { act } from '@testing-library/react';

/**
 * An `IntersectionObserver` a test can drive: it remembers what was observed and lets the test say which element crosses the middle of
 * the screen, so the reader's place on a page with an index (a document, the help page) can be moved without a layout. Stub it with
 * `vi.stubGlobal('IntersectionObserver', FakeObserver)` and undo it with `vi.unstubAllGlobals()` and `FakeObserver.all = []`.
 */
export class FakeObserver {
  static all: FakeObserver[] = [];
  readonly seen = new Set<Element>();

  constructor(readonly callback: IntersectionObserverCallback) {
    FakeObserver.all.push(this);
  }

  observe(element: Element) {
    this.seen.add(element);
  }

  unobserve() {}

  disconnect() {
    this.seen.clear();
  }

  takeRecords() {
    return [];
  }
}

/** The element with this id crosses the middle line of the screen (or leaves it). */
export const crossing = (id: string, isIntersecting: boolean): void => {
  const observer = FakeObserver.all.at(-1);
  const target = document.getElementById(id);
  if (!observer || !target) throw new Error(`no observer or no ${id}`);
  act(() =>
    observer.callback(
      [{ target, isIntersecting } as unknown as IntersectionObserverEntry],
      observer as unknown as IntersectionObserver,
    ),
  );
};
