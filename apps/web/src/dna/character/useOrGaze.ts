import { useEffect, useState, type RefObject } from 'react';
import { gazeToward, isSecretField, isTextEntry, STRAIGHT, type Gaze } from './gaze.js';

/** What the eyes are doing: where they look, whether they are shut, and how many times they have blinked at a change of field. */
export interface OrEyes {
  readonly gaze: Gaze;
  readonly shut: boolean;
  readonly blinks: number;
}

/** The length of a typed line at which the eyes have reached the far end of the field. */
const FULL_LINE = 32;

const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Where Or looks, from where the focus is inside `scope` (the card): at the field in focus, along it as the person types,
 * straight ahead anywhere else (a box to tick, a button), with the eyes shut for a password or a code - the rule for the
 * whole site, and it never reads what a secret holds. A blink goes with each move to another place. Under reduced motion
 * the eyes do not move, and shutting them stays: that is a change of state, not motion.
 */
export const useOrGaze = (
  scope: RefObject<HTMLElement | null>,
  or: RefObject<Element | null>,
): OrEyes => {
  const [eyes, setEyes] = useState<OrEyes>({ gaze: STRAIGHT, shut: false, blinks: 0 });

  useEffect(() => {
    const root = scope.current;
    if (root === null) return undefined;
    // The place the eyes were last turned to, so that a blink goes only with a change of place.
    let last: EventTarget | null = null;

    const turnTo = (target: Element, moved: boolean) => {
      const blink = moved ? 1 : 0;
      if (isSecretField(target)) {
        setEyes((now) => ({ gaze: STRAIGHT, shut: true, blinks: now.blinks + blink }));
        return;
      }
      const orBox = or.current?.getBoundingClientRect();
      if (!isTextEntry(target) || orBox === undefined || prefersReducedMotion()) {
        setEyes((now) => ({ gaze: STRAIGHT, shut: false, blinks: now.blinks + blink }));
        return;
      }
      const typed = (target as HTMLInputElement | HTMLTextAreaElement).value.length;
      const gaze = gazeToward(
        orBox,
        target.getBoundingClientRect(),
        typed / FULL_LINE,
        getComputedStyle(target).direction === 'rtl',
      );
      setEyes((now) => ({ gaze, shut: false, blinks: now.blinks + blink }));
    };

    const onFocusIn = (event: FocusEvent) => {
      if (!(event.target instanceof Element)) return;
      turnTo(event.target, event.target !== last);
      last = event.target;
    };
    const onFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget;
      if (next instanceof Node && root.contains(next)) return;
      last = null;
      setEyes((now) => ({ gaze: STRAIGHT, shut: false, blinks: now.blinks }));
    };
    const onInput = (event: Event) => {
      if (event.target instanceof Element && !isSecretField(event.target)) {
        turnTo(event.target, false);
      }
    };

    root.addEventListener('focusin', onFocusIn);
    root.addEventListener('focusout', onFocusOut);
    root.addEventListener('input', onInput);
    return () => {
      root.removeEventListener('focusin', onFocusIn);
      root.removeEventListener('focusout', onFocusOut);
      root.removeEventListener('input', onInput);
    };
  }, [scope, or]);

  return eyes;
};
