import type { Location } from 'react-router';

/** Where a sign-in should return to, carried in the router state by `RequireAuth`. */
export interface RedirectState {
  readonly from?: Pick<Location, 'pathname' | 'search'>;
}

/** The path a sign-in returns to, from the router state; only a path inside this app, never an absolute or protocol-relative URL. */
export const returnPathOf = (state: unknown): string | undefined => {
  const from = (state as RedirectState | null)?.from;
  if (from === undefined || !from.pathname.startsWith('/') || from.pathname.startsWith('//')) {
    return undefined;
  }
  return `${from.pathname}${from.search}`;
};
