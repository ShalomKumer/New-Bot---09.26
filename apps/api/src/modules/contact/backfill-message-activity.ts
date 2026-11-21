import { ContactMessageModel } from './contact-message.model.js';

/**
 * Gives every message written before the conversation existed the time of its last message (`activityAt`), which is then its own
 * time (`createdAt`). The inbox and the person's list are ordered by it and paged with a cursor on it: a row without it would fall to
 * the end of the first page and never be reached by the next one. Run by `db:indexes` on every deploy; a second run changes nothing.
 * Returns how many rows it changed.
 */
export const backfillMessageActivity = async (): Promise<number> => {
  const result = await ContactMessageModel.updateMany(
    { activityAt: { $exists: false } },
    [{ $set: { activityAt: '$createdAt' } }],
    { updatePipeline: true },
  );
  return result.modifiedCount;
};
