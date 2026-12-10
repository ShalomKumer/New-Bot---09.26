import { AuditLogModel } from '../../../audit/audit-log.model.js';
import {
  COUNTED_LOOK_ACTIONS,
  HEAVY_LOOKS_PER_HOUR,
  HEAVY_LOOKS_WINDOW_MS,
} from '../../../admin-looks/admin-looks.constants.js';
import type { Problem } from '../problem.types.js';

/**
 * The busiest admin account's looks at people in the last hour, read from the security log (every look is written there BEFORE it is
 * answered, so nothing is missed and nothing new is stored). More than `HEAVY_LOOKS_PER_HOUR` is a problem, and it ends by itself when the
 * last hour holds that many or fewer (looks spread over time end it sooner than an hour after the last one). Failures count too: a run of misses on ids is what a walk through the accounts looks like. The
 * problem holds the count and names nobody - the log says which account, and in what. A look at the log with both an account and a
 * person filter is written twice (one entry for each person it names), so such a look counts twice.
 */
export const observeHeavyLooks = async (now: Date): Promise<Problem[]> => {
  const [busiest] = await AuditLogModel.aggregate<{ readonly looks: number }>([
    {
      $match: {
        action: { $in: [...COUNTED_LOOK_ACTIONS] },
        createdAt: { $gt: new Date(now.getTime() - HEAVY_LOOKS_WINDOW_MS) },
        actorUserId: { $exists: true },
      },
    },
    { $group: { _id: '$actorUserId', looks: { $sum: 1 } } },
    { $sort: { looks: -1 } },
    { $limit: 1 },
  ]);
  return busiest !== undefined && busiest.looks > HEAVY_LOOKS_PER_HOUR
    ? [{ kind: 'admin_looks_heavy', count: busiest.looks }]
    : [];
};
