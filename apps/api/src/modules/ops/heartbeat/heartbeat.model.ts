import { model, Schema, type InferSchemaType, type Model } from 'mongoose';
import { OPS_LOOPS } from '../ops.constants.js';

/**
 * When each loop of the worker last finished a pass (docs/deploy.md, "Monitoring"). One row per loop, written by the worker and read by
 * the API's watch. The platform's own state: it holds nothing about a person.
 */
const heartbeatSchema = new Schema({
  loop: { type: String, required: true, enum: OPS_LOOPS },
  beatAt: { type: Date, required: true },
});

/** One row per loop. */
heartbeatSchema.index({ loop: 1 }, { unique: true });

export type OpsHeartbeat = InferSchemaType<typeof heartbeatSchema>;
export const OpsHeartbeatModel: Model<OpsHeartbeat> = model<OpsHeartbeat>(
  'OpsHeartbeat',
  heartbeatSchema,
);
