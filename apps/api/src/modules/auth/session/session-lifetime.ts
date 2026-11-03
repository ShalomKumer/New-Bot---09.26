/**
 * How long a sign-in lasts (iron rule S5, `docs/compliance.md`). Two limits, and the sooner one wins:
 *
 * - **Idle:** a refresh token that is not used for 7 days is over. Every renewal issues a new one, so a
 *   browser that is used keeps going.
 * - **Absolute:** 30 days from the moment the person signed in, however much it is used. Renewals carry the
 *   moment of the sign-in (`signedInAt`) forward and never move it; only a new proof - a password, a code,
 *   Google - starts a new count.
 *
 * "Over" means signing in again. Nothing of the account is deleted.
 */
export const REFRESH_IDLE_TTL_SECONDS = 7 * 24 * 60 * 60;
export const REFRESH_ABSOLUTE_TTL_SECONDS = 30 * 24 * 60 * 60;

/** When a refresh token issued at `now` for a sign-in that began at `signedInAt` stops being good. */
export const refreshExpiryOf = (signedInAt: Date, now: Date): Date =>
  new Date(
    Math.min(
      now.getTime() + REFRESH_IDLE_TTL_SECONDS * 1000,
      signedInAt.getTime() + REFRESH_ABSOLUTE_TTL_SECONDS * 1000,
    ),
  );

/**
 * The earliest `signedInAt` a live sign-in can have. A database filter reads this next to `expiresAt`, so the
 * absolute limit holds even for a row whose `expiresAt` says otherwise; a row with no `signedInAt` (made before
 * the limit existed) never matches `$gt` against it, and is over.
 */
export const oldestLiveSignIn = (now: Date): Date =>
  new Date(now.getTime() - REFRESH_ABSOLUTE_TTL_SECONDS * 1000);

/** The same rule for a row already loaded. A sign-in that began exactly 30 days ago is over. */
export const signInIsWithinLimit = (signedInAt: Date | null | undefined, now: Date): boolean =>
  signedInAt instanceof Date && signedInAt.getTime() > oldestLiveSignIn(now).getTime();
