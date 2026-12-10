import { model, Schema, type InferSchemaType, type Model } from 'mongoose';
import { OPS_LOOPS } from '../ops.constants.js';

/**
 * When each loop of the worker last finished a pass (docs/deploy.md, "Monitoring"). One row per loop, written by the worker and read by
 * the API's watch. The platform's own state: it holds nothing about a person. `armedAt` is the first moment the daily copy's loop ran: a row
 * that has it and no `beatAt` is a copy that was expected and never came, so the silence is counted from a moment that survives a restart of
 * the API (docs/database.md, ADR-15).
 */
const heartbeatSchema = new Schema({
  loop: { type: String, required: true, enum: OPS_LOOPS },
  beatAt: { type: Date },
  armedAt: { type: Date },
});

/** One row per loop. */
heartbeatSchema.index({ loop: 1 }, { unique: true });

export type OpsHeartbeat = InferSchemaType<typeof heartbeatSchema>;
export const OpsHeartbeatModel: Model<OpsHeartbeat> = model<OpsHeartbeat>(
  'OpsHeartbeat',
  heartbeatSchema,
);
