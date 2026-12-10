import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';

/**
 * The open and shut of the bar's menu on a narrow screen.
 *
 * The menu is open for one location only: any navigation - a link in the menu, back/forward, a redirect - closes it.
 * Forgetting the location (not just comparing it) matters: a history entry keeps its key, so going Back to where it
 * was opened must not reopen it. While open, Escape closes it wherever focus is (Safari does not focus a button on
 * click) and a tap outside the bar closes it. Focus goes back to the menu button only when it was in the bar (or
 * nowhere) - never pulled out of a form field the person moved on to.
 */
export const useMenuDisclosure = () => {
  const location = useLocation();
  const [openAt, setOpenAt] = useState<string | null>(null);
  if (openAt !== null && openAt !== location.key) setOpenAt(null);
  const open = openAt !== null;
  const barRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const inBar = (node: Node | null) => node !== null && barRef.current?.contains(node) === true;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const active = document.activeElement;
      setOpenAt(null);
      if (active === null || active === document.body || inBar(active)) {
        buttonRef.current?.focus();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!inBar(event.target as Node | null)) setOpenAt(null);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  const toggle = () => setOpenAt(open ? null : location.key);
  /** Shuts the menu without a navigation: a jump to a place on the same page does not change the location, so it asks for this. */
  const close = () => setOpenAt(null);

  return { open, toggle, close, barRef, buttonRef };
};
