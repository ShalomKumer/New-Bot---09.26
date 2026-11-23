import type { ExchangeAdapter, ExchangeAdapterRegistry } from '../../exchanges/adapter.js';
import type { Logger } from '../../platform/logger.js';
import type { AuditService } from '../audit/audit.service.js';
import { POLL_INTERVAL_MS, SIGNALS_PER_TICK } from './engine.constants.js';
import { runOrders } from './execution/run-orders.js';
import { claimNextSignal } from './fan-out/claim-signal.js';
import { fanOutSignal } from './fan-out/fan-out-signal.js';
import { reapStuckSignals } from './fan-out/signal-reaper.js';

/** Everything one tick of the worker needs. The clock is injected so a test can let time pass. */
export interface EngineDependencies {
  readonly adapters: ExchangeAdapterRegistry<ExchangeAdapter>;
  readonly encryptionKey: Buffer;
  readonly logger: Logger;
  readonly audit: AuditService;
  /** Names this worker on the signals it claims, so a stuck signal says who held it. */
  readonly workerId: string;
  readonly now: () => Date;
}

/** The name of an error, and nothing else of it: its message and fields can carry a signed request. */
const errorName = (error: unknown): string => (error instanceof Error ? error.name : 'unknown');

/**
 * One pass of the worker, in this order: give back the signals whose worker went quiet; fan out the signals that are waiting, oldest first
 * (each into one order per bot that may trade it); then work on the bots whose orders are due. A signal that cannot be fanned out is logged
 * by the error's name only and left `processing`: the reaper gives it back after its lock, and the fan-out is safe to run again.
 */
export const runTick = async (
  deps: EngineDependencies,
): Promise<{ signals: number; bots: number }> => {
  // Each stage is on its own: a failure in one never skips the orders, which include asking about orders that were already sent.
  try {
    await reapStuckSignals({ now: deps.now, logger: deps.logger });
  } catch (error) {
    deps.logger.error({ error: errorName(error) }, 'The signal reaper failed');
  }

  let signals = 0;
  for (let i = 0; i < SIGNALS_PER_TICK; i += 1) {
    let signal;
    try {
      signal = await claimNextSignal({ workerId: deps.workerId, now: deps.now });
    } catch (error) {
      deps.logger.error({ error: errorName(error) }, 'A signal could not be claimed');
      break;
    }
    if (signal === null) break;
    try {
      await fanOutSignal({ signal, now: deps.now });
      signals += 1;
    } catch (error) {
      deps.logger.error(
        { signalId: signal._id.toString(), error: errorName(error) },
        'A signal could not be fanned out; it is left for the reaper',
      );
    }
  }

  const { bots } = await runOrders(deps);
  return { signals, bots };
};

/** A loop that calls `tick` again and again, one at a time. */
export interface EngineLoop {
  start(): void;
  /** Stops after the tick in progress has finished: a shutdown never leaves a step half done. */
  stop(): Promise<void>;
}

/**
 * Runs `tick` forever with a pause between two ticks - never two at once, so a slow exchange slows the loop and does not pile ticks up. A
 * tick that throws is logged by its error's name only (the error itself can carry a signed request) and the loop goes on.
 */
export const createEngineLoop = ({
  tick,
  intervalMs = POLL_INTERVAL_MS,
  logger,
}: {
  tick: () => Promise<unknown>;
  intervalMs?: number;
  logger: Logger;
}): EngineLoop => {
  let stopping = false;
  let timer: NodeJS.Timeout | undefined;
  let inFlight: Promise<void> = Promise.resolve();

  const schedule = (): void => {
    if (stopping) return;
    timer = setTimeout(() => {
      inFlight = (async () => {
        try {
          await tick();
        } catch (error) {
          logger.error(
            { error: error instanceof Error ? error.name : 'unknown' },
            'A worker tick failed',
          );
        }
        schedule();
      })();
    }, intervalMs);
  };

  return {
    start: schedule,
    stop: async () => {
      stopping = true;
      if (timer !== undefined) clearTimeout(timer);
      await inFlight;
    },
  };
};
