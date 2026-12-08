import type { Types } from 'mongoose';
import { SEND_LEASE_MS, START_MAIL_GAP_MS } from '../ops.constants.js';
import { OpsProblemModel, problemOfRow } from './problem.model.js';
import type { Problem } from './problem.types.js';

/** Which of the two things is told about a problem. */
export type Moment = 'started' | 'ended';

/** Tells the operator one thing. Resolves true when it left, false to be tried again; never rejects. */
export type Tell = (problem: Problem, moment: Moment, at: Date) => Promise<boolean>;

/** The rows that owe a mail of the start, and of the end. A start waits out the gap after the last one. */
const owing = (moment: Moment, now: Date): Record<string, unknown> =>
  moment === 'started'
    ? {
        open: true,
        startToldAt: { $exists: false },
        $or: [
          { lastStartMailAt: { $exists: false } },
          { lastStartMailAt: { $lte: new Date(now.getTime() - START_MAIL_GAP_MS) } },
        ],
      }
    : { open: false, startToldAt: { $exists: true }, endToldAt: { $exists: false } };

/** Takes a row for this pass, so two passes at once never send the same mail. Null when it is taken or no longer owes it. */
const claim = (id: Types.ObjectId, moment: Moment, now: Date) =>
  OpsProblemModel.findOneAndUpdate(
    {
      _id: id,
      $and: [
        owing(moment, now),
        { $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: now } }] },
      ],
    },
    { $set: { leaseUntil: new Date(now.getTime() + SEND_LEASE_MS) } },
    { returnDocument: 'after' },
  ).lean();

/** Sends what is owed, one problem at a time, and marks only what left: a failed mail is tried again on the next pass. */
export const tellProblems = async ({
  now,
  tell,
}: {
  readonly now: Date;
  readonly tell: Tell;
}): Promise<void> => {
  for (const moment of ['started', 'ended'] as const) {
    const due = await OpsProblemModel.find(owing(moment, now)).select('_id').lean();
    for (const { _id } of due) {
      const row = await claim(_id, moment, now);
      if (row === null) continue;
      const problem = problemOfRow(row);
      const at = moment === 'started' ? row.openedAt : (row.endedAt ?? now);
      const left = problem !== null && (await tell(problem, moment, at));
      const told =
        moment === 'started' ? { startToldAt: now, lastStartMailAt: now } : { endToldAt: now };
      await OpsProblemModel.updateOne(
        { _id },
        { ...(left ? { $set: told } : {}), $unset: { leaseUntil: 1 } },
      );
    }
  }
};
