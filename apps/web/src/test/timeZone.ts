import { afterEach, beforeEach, vi } from 'vitest';

const zoneNow = (): string => new Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Runs the tests of the enclosing `describe` in the given IANA time zone (`Asia/Jerusalem`), whatever the
 * machine's own is, and puts the machine's zone back after each one. CI runs in UTC and a person's machine in
 * theirs: a test that turns a calendar day into a moment has to name the zone it is for, or it passes in one
 * place and fails in the other (`lib/dateTime.test.ts`).
 *
 * It fails loudly when the zone did not take (or did not come back), so a test can never "pass in Los
 * Angeles" in some other zone.
 *
 * It moves `Date`, and every `Intl` formatter made after it. A formatter made at import keeps the zone it was
 * made in, so `formatDateTime` and `formatDay` (`lib/dateTime.ts`) still speak the machine's: do not assert
 * their text under this helper.
 */
export const useTimeZone = (zone: string): void => {
  let machine = '';
  const take = (wanted: string): void => {
    vi.stubEnv('TZ', wanted);
    if (zoneNow() !== wanted) {
      throw new Error(`The test asked for the time zone ${wanted} and is running in ${zoneNow()}.`);
    }
  };
  beforeEach(() => {
    machine = zoneNow();
    take(zone);
  });
  afterEach(() => {
    // Not `vi.unstubAllEnvs()`: that deletes `TZ`, and Node then stays in the zone it was last given.
    take(machine);
  });
};
