/**
 * Puts focus on the page's own heading (the `h1` inside `main`, in the frame of `PageShell`). For when the control that had focus
 * is gone for good - a deleted card - and nothing nearer is the right place to land.
 */
export const focusPageHeading = (): void => {
  document.querySelector<HTMLElement>('main h1')?.focus();
};
