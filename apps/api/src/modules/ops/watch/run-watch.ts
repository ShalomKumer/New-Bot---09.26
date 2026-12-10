import type { Market } from '../../exchange-health/exchange-health.js';
import type { OpsLoop } from '../ops.constants.js';
import { observeGivenUpMails } from './observe/given-up-mails.js';
import { observeHeavyLooks } from './observe/heavy-looks.js';
import { observeMarketsDown } from './observe/markets-down.js';
import { observeLoops } from './observe/silent-loops.js';
import { observeStuckSignals } from './observe/stuck-signals.js';
import { OpsProblemModel } from './problem.model.js';
import { recordProblems } from './record-problems.js';
import { tellProblems, type Tell } from './tell-problems.js';

export interface WatchDependencies {
  /** The clock; tests move it. */
  readonly now: () => Date;
  /** When this watch started looking: a silence it has not seen in full is not yet judged. */
  readonly watchingSince: Date;
  /** The markets this deployment has switched on: no other is watched. */
  readonly markets: readonly Market[];
  readonly tell: Tell;
  /** The loops of the worker this deployment runs; every loop when it is not given. */
  readonly loops?: readonly OpsLoop[];
}

/**
 * One look of the monitoring: what is wrong, written down and told. `healthy` says that no fault of the site is open after it (the alarm of an
 * admin's looks is a problem to tell, not a fault). A look that
 * cannot read the database throws and changes nothing, so no problem is ever closed by a failure to see it.
 */
export const runWatch = async ({
  now,
  watchingSince,
  markets,
  tell,
  loops,
}: WatchDependencies): Promise<{ healthy: boolean }> => {
  const at = now();
  const silent = await observeLoops({
    now: at,
    watchingSince,
    ...(loops === undefined ? {} : { loops }),
  });
  const rest = [
    ...(await observeStuckSignals(at)),
    ...(await observeGivenUpMails(at)),
    ...(await observeMarketsDown(at, markets)),
    ...(await observeHeavyLooks(at)),
  ];
  await recordProblems({ found: [...silent.found, ...rest], unsure: silent.unsure }, at);
  await tellProblems({ now: at, tell });
  // A security alarm (an admin account's looks) is not a fault of the site: the admins are mailed, and the sign of life to the outside
  // service goes on, so that a real outage during the alarm is still reported and the outside monitor is not made to cry wolf.
  return {
    healthy:
      (await OpsProblemModel.exists({ open: true, kind: { $ne: 'admin_looks_heavy' } })) === null,
  };
};
