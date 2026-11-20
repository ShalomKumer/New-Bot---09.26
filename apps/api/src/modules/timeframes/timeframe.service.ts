import { DEFAULT_TIMEFRAMES, saveTimeframesSchema } from '@app/shared';
import { isDuplicateKeyError } from '../../platform/db/mongo-errors.js';
import type { Logger } from '../../platform/logger.js';
import { createAuditService } from '../audit/audit.service.js';
import {
  TIMEFRAME_LIST_ID,
  TimeframeListModel,
  type TimeframeList,
} from './timeframe-list.model.js';
import type { TimeframeListView, TimeframeService } from './timeframe.types.js';

export type { TimeframeListView, TimeframeService } from './timeframe.types.js';

/** What is shown while nobody has saved a list. */
const defaultView = (): TimeframeListView => ({
  timeframes: [...DEFAULT_TIMEFRAMES],
  updatedAt: null,
  isDefault: true,
});

/** Builds the time-frame list service. The helpers inside read the logger, so they live with the factory. */
export const createTimeframeService = ({ logger }: { logger: Logger }): TimeframeService => {
  const audit = createAuditService(logger);

  // Re-read through the shared schema on the way out: what leaves the API is exactly what the schema describes, longest first. A stored
  // list that no longer parses is shown as the default (and logged) rather than failing, and an operator can save over it.
  const toView = (stored: TimeframeList & { updatedAt?: Date }): TimeframeListView => {
    const parsed = saveTimeframesSchema.safeParse({ timeframes: stored.timeframes });
    if (!parsed.success) {
      logger.error('The stored time-frame list does not match the schema; showing the default one');
      return defaultView();
    }
    return {
      timeframes: parsed.data.timeframes,
      updatedAt: stored.updatedAt?.toISOString() ?? null,
      isDefault: false,
    };
  };

  return {
    async get() {
      const stored = await TimeframeListModel.findById(TIMEFRAME_LIST_ID).lean();
      return stored === null ? defaultView() : toView(stored);
    },

    async save(input, adminId, meta) {
      // What the operators were offered until now, for the log only; two saves at once may both read the same one.
      const before = await TimeframeListModel.findById(TIMEFRAME_LIST_ID).lean();
      const previous = before === null ? defaultView() : toView(before);

      const write = () =>
        TimeframeListModel.findOneAndUpdate(
          { _id: TIMEFRAME_LIST_ID },
          { $set: { timeframes: input.timeframes, updatedBy: adminId } },
          { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
        ).lean();

      let saved: (TimeframeList & { updatedAt?: Date }) | null;
      try {
        saved = await write();
      } catch (error) {
        // Two first saves at once can both try to make the one document: the loser's retry then finds it and replaces it.
        if (!isDuplicateKeyError(error)) throw error;
        saved = await write();
      }
      if (saved === null) throw new Error('The time-frame list was not saved');

      audit.record({
        action: 'bot.timeframes_saved',
        actorUserId: adminId,
        targetType: 'timeframes',
        targetId: TIMEFRAME_LIST_ID,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { timeframes: input.timeframes, previous: previous.timeframes },
      });
      return toView(saved);
    },
  };
};
