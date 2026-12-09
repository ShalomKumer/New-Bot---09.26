import { isDuplicateKeyError } from '../../../platform/db/mongo-errors.js';
import { isSet } from '../../../platform/is-set.js';
import { OpsProblemModel } from './problem.model.js';
import { problemKeyOf, type Observation, type Problem } from './problem.types.js';

/** What a problem's row says about it, besides its state. */
const factsOf = (problem: Problem) => ({ ...problem, key: problemKeyOf(problem) });

/** Opens a problem that is found, or keeps it open with the newest count. */
const keepOpen = async (problem: Problem, now: Date): Promise<void> => {
  const facts = factsOf(problem);
  const row = await OpsProblemModel.findOne({ key: facts.key }).lean();

  if (row === null) {
    try {
      await OpsProblemModel.create({ ...facts, open: true, openedAt: now });
    } catch (error) {
      // Another pass made the row a moment ago: it is open, which is what was wanted.
      if (!isDuplicateKeyError(error)) throw error;
    }
    return;
  }

  if (row.open) {
    await OpsProblemModel.updateOne({ _id: row._id }, { $set: facts });
    return;
  }

  // It had ended. When its start was told and its end was not yet, nobody heard that it ended: the same episode goes on.
  const sameEpisode = isSet(row.startToldAt) && !isSet(row.endToldAt);
  await OpsProblemModel.updateOne(
    { _id: row._id, open: false },
    sameEpisode
      ? { $set: { ...facts, open: true }, $unset: { endedAt: 1 } }
      : {
          $set: { ...facts, open: true, openedAt: now },
          $unset: { endedAt: 1, startToldAt: 1, endToldAt: 1 },
        },
  );
};

/** Writes one look into the rows: what was found is open, and what was open and is neither found nor unsure has ended. */
export const recordProblems = async ({ found, unsure }: Observation, now: Date): Promise<void> => {
  for (const problem of found) await keepOpen(problem, now);
  await OpsProblemModel.updateMany(
    { open: true, key: { $nin: [...found.map(problemKeyOf), ...unsure] } },
    { $set: { open: false, endedAt: now } },
  );
};
