import type { OpsLoop } from '../ops.constants.js';
import { OpsHeartbeatModel } from './heartbeat.model.js';

/** Stores "this loop finished at this moment": one row per loop. */
export const storePulse = async (loop: OpsLoop, at: Date): Promise<void> => {
  await OpsHeartbeatModel.updateOne({ loop }, { $set: { beatAt: at } }, { upsert: true });
};

/**
 * Writes down, once, that this loop is expected to beat from now on: the first call makes the row, every later one changes nothing. A loop
 * that never beats is then silent from this moment and not from the moment the API happened to start looking.
 */
export const armPulse = async (loop: OpsLoop, at: Date): Promise<void> => {
  await OpsHeartbeatModel.updateOne({ loop }, { $setOnInsert: { armedAt: at } }, { upsert: true });
};

/** The moment a loop last stored a pulse, or null when it never has. */
export const readPulse = async (loop: OpsLoop): Promise<Date | null> => {
  const row = await OpsHeartbeatModel.findOne({ loop }).lean();
  return row?.beatAt ?? null;
};
