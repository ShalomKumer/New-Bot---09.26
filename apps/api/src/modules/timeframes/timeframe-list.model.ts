import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';
import { TIMEFRAME_LIMITS } from '@app/shared';

/** The one document of the collection has this `_id`, so a second one cannot exist and no index is needed to say so. */
export const TIMEFRAME_LIST_ID = 'timeframes';

/**
 * The time frames an operator offers when a strategy is made or changed: one list for the whole site (docs/design/trading.md). It is
 * the operator's setting, not anyone's data. The shared schema is the authority on what a value is; what is declared here is the second
 * door: the same format and the same limits, so an update that skipped the schema is refused too.
 */
const timeframeListSchema = new Schema(
  {
    _id: { type: String, required: true },
    timeframes: {
      type: [{ type: String, match: /^[1-9][0-9]{0,2}(m|h|D|W|M)$/ }],
      required: true,
      validate: {
        validator: (values: readonly string[]) =>
          values.length >= TIMEFRAME_LIMITS.min && values.length <= TIMEFRAME_LIMITS.max,
        message: `the list holds from ${TIMEFRAME_LIMITS.min} to ${TIMEFRAME_LIMITS.max} time frames`,
      },
    },
    updatedBy: { type: Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

export type TimeframeList = InferSchemaType<typeof timeframeListSchema>;
export const TimeframeListModel: Model<TimeframeList> = model<TimeframeList>(
  'TimeframeList',
  timeframeListSchema,
);
