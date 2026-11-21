/**
 * A page that wants the focus on something of its own after a client-side navigation says so in the router state, and `RouteFocus` leaves
 * the focus alone: "back" from a conversation's page lands on the row of that conversation in the list, not on the page's title
 * (docs/design/support-thread.md, "For stage 4"). The row exists only after the list has loaded, so the page puts the focus there itself.
 */
export interface FocusHandoff {
  /** The id of the record whose row takes the focus when its list is on screen. */
  readonly focusThread: string;
}

/** The router state that hands the focus to the row of one conversation. */
export const handoffTo = (threadId: string): FocusHandoff => ({ focusThread: threadId });

/** The conversation whose row should take the focus, or `null` when the navigation handed nothing over. */
export const handoffOf = (state: unknown): string | null => {
  if (typeof state !== 'object' || state === null) return null;
  const id = (state as { focusThread?: unknown }).focusThread;
  return typeof id === 'string' && id !== '' ? id : null;
};
