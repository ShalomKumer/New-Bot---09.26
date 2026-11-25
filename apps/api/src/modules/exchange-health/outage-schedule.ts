import {
  DOWN_CHECK_EVERY_MS,
  DOWN_SLOW_AFTER_MS,
  DOWN_SLOW_CHECK_EVERY_MS,
  OUTAGE_RETRY_DELAYS_MS,
  OUTAGE_TRIES,
} from '../engine/engine.constants.js';
import { isSet } from '../../platform/is-set.js';

/** Where a series stands after one more failed try, and when it is checked next. */
export type SeriesStep =
  | { readonly state: 'retrying'; readonly nextTryAt: Date }
  | { readonly state: 'down'; readonly downSince: Date; readonly nextTryAt: Date };

/** How often a `down` exchange is checked, by how long it has been down. */
const downInterval = (downSince: Date, now: Date): number =>
  now.getTime() - downSince.getTime() < DOWN_SLOW_AFTER_MS
    ? DOWN_CHECK_EVERY_MS
    : DOWN_SLOW_CHECK_EVERY_MS;

/** The time the series still has before it would reach `down`, from the wait that follows failed try number `tries`. */
const restOfSeriesMs = (tries: number): number =>
  OUTAGE_RETRY_DELAYS_MS.slice(Math.max(0, tries - 1)).reduce((sum, wait) => sum + wait, 0);

/**
 * The next step of a series after failed try number `tries` (the first failure is 1). It is `down` at the tenth, when it already was down, or
 * when the exchange asked us to wait longer than the rest of the series would take (a ban): then the ten tries could not happen in time, and the
 * owners are told now. A wait the exchange asked for is always kept.
 */
export const nextSeriesStep = ({
  tries,
  downSince,
  retryAfterMs,
  now,
}: {
  tries: number;
  downSince: Date | undefined | null;
  retryAfterMs?: number | undefined;
  now: Date;
}): SeriesStep => {
  const asked = retryAfterMs ?? 0;
  if (isSet(downSince) || tries >= OUTAGE_TRIES || asked > restOfSeriesMs(tries)) {
    const since = downSince ?? now;
    return {
      state: 'down',
      downSince: since,
      nextTryAt: new Date(now.getTime() + Math.max(downInterval(since, now), asked)),
    };
  }
  const wait = OUTAGE_RETRY_DELAYS_MS[Math.max(0, tries - 1)] ?? DOWN_CHECK_EVERY_MS;
  return { state: 'retrying', nextTryAt: new Date(now.getTime() + Math.max(wait, asked)) };
};
