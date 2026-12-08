import type { Logger } from '../../../platform/logger.js';
import { BEAT_EVERY_MS, type OpsLoop } from '../ops.constants.js';
import { OpsHeartbeatModel } from './heartbeat.model.js';

export interface BeatDependencies {
  readonly loop: OpsLoop;
  readonly logger: Logger;
  /** The clock; tests move it. */
  readonly now: () => Date;
  /** Also run after a pulse is stored: the engine loop writes the container's health file here. */
  readonly alsoWrite?: (at: Date) => void;
}

/**
 * The pulse of one loop: stores "finished a pass at this moment", at most once in `BEAT_EVERY_MS`. It never rejects, because a pulse
 * that cannot be written must not stop an order; a write that failed is tried again on the next pass, and logged at most once in the
 * same time.
 */
export const createBeat = ({
  loop,
  logger,
  now,
  alsoWrite,
}: BeatDependencies): (() => Promise<void>) => {
  let writtenAt: number | undefined;
  let complainedAt: number | undefined;
  return async () => {
    const at = now();
    if (writtenAt !== undefined && at.getTime() - writtenAt < BEAT_EVERY_MS) return;
    try {
      await OpsHeartbeatModel.updateOne({ loop }, { $set: { beatAt: at } }, { upsert: true });
      alsoWrite?.(at);
      writtenAt = at.getTime();
    } catch (error) {
      if (complainedAt !== undefined && at.getTime() - complainedAt < BEAT_EVERY_MS) return;
      complainedAt = at.getTime();
      logger.error(
        { loop, error: error instanceof Error ? error.name : 'unknown' },
        'A heartbeat could not be written',
      );
    }
  };
};

/** A tick that beats after it finished. A tick that threw does not beat: the loop did not finish a pass. */
export const beating =
  (tick: () => Promise<unknown>, beat: () => Promise<void>): (() => Promise<void>) =>
  async () => {
    await tick();
    await beat();
  };
