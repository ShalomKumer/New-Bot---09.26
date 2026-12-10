import type { OpsLoop } from '../ops.constants.js';
import { OpsHeartbeatModel } from './heartbeat.model.js';

/** Stores "this loop finished at this moment": one row per loop. */
export const storePulse = async (loop: OpsLoop, at: Date): Promise<void> => {
  await OpsHeartbeatModel.updateOne({ loop }, { $set: { beatAt: at } }, { upsert: true });
};

/** The moment a loop last stored a pulse, or null when it never has. */
export const readPulse = async (loop: OpsLoop): Promise<Date | null> => {
  const row = await OpsHeartbeatModel.findOne({ loop }).lean();
  return row?.beatAt ?? null;
};
