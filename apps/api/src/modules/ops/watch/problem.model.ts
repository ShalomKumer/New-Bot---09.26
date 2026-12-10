import { model, Schema, type InferSchemaType, type Model } from 'mongoose';
import { exchangeIdSchema, exchangeNetworkSchema } from '@app/shared';
import { OPS_LOOPS } from '../ops.constants.js';
import { PROBLEM_KINDS, type Problem } from './problem.types.js';

/**
 * What the monitoring found wrong, and whether the operator was told (docs/deploy.md, "Monitoring"). One row for each problem there can
 * be, kept and reused: a handful of rows for ever. The platform's own state: it holds nothing about a person.
 */
const problemSchema = new Schema({
  /** `problemKeyOf`: the kind, and the loop or the market it is about. */
  key: { type: String, required: true, maxlength: 80 },
  kind: { type: String, required: true, enum: PROBLEM_KINDS },
  loop: { type: String, enum: OPS_LOOPS },
  exchange: { type: String, enum: exchangeIdSchema.options },
  network: { type: String, enum: exchangeNetworkSchema.options },
  count: { type: Number, min: 0 },

  open: { type: Boolean, required: true },
  openedAt: { type: Date, required: true },
  endedAt: { type: Date },
  /** When the mail of the start, and of the end, of the current episode left. */
  startToldAt: { type: Date },
  endToldAt: { type: Date },
  /** The last mail of a start, of any episode: the next one waits `START_MAIL_GAP_MS` after it. */
  lastStartMailAt: { type: Date },
  /** A pass holds the row until this moment while it sends. */
  leaseUntil: { type: Date },
});

/** One row for each problem. */
problemSchema.index({ key: 1 }, { unique: true });

export type OpsProblem = InferSchemaType<typeof problemSchema>;
export const OpsProblemModel: Model<OpsProblem> = model<OpsProblem>('OpsProblem', problemSchema);

/** The problem a stored row describes, or null for a row that lacks what its kind needs. */
export const problemOfRow = (row: OpsProblem): Problem | null => {
  switch (row.kind) {
    case 'loop_silent':
      return row.loop ? { kind: row.kind, loop: row.loop } : null;
    case 'market_down':
      return row.exchange && row.network
        ? { kind: row.kind, exchange: row.exchange, network: row.network }
        : null;
    case 'signals_stuck':
    case 'mails_given_up':
    case 'admin_looks_heavy':
      return { kind: row.kind, count: row.count ?? 0 };
  }
};
