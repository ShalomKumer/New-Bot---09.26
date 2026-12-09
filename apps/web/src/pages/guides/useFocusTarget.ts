import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

/**
 * Puts the focus where a person would look next, once the page has been redrawn: the thing that took the place of one that was removed,
 * the new field, or the same button where it moved to (a node that is moved may lose the focus). The targets are the `data-guide-focus`
 * keys that the cards carry, found inside `rootRef`. `focusOn(key)` can be called in the same batch as the change that makes the target
 * exist, and also after an `await`: the focus moves after the next render either way.
 */
export const useFocusTarget = (rootRef: RefObject<HTMLElement | null>) => {
  const [request, setRequest] = useState<{ readonly key: string; readonly order: number } | null>(
    null,
  );
  const order = useRef(0);

  useEffect(() => {
    if (request === null) return;
    rootRef.current?.querySelector<HTMLElement>(`[data-guide-focus="${request.key}"]`)?.focus();
  }, [request, rootRef]);

  return useCallback((key: string) => {
    order.current += 1;
    setRequest({ key, order: order.current });
  }, []);
};
