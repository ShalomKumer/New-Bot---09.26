import type { ExchangeAdapter, ExchangeAdapterRegistry } from '../../exchanges/adapter.js';
import type { Logger } from '../../platform/logger.js';
import type { AuditService } from '../audit/audit.service.js';
import type { RealMoneyGate } from '../connections/network/real-money-gate.js';
import { POLL_INTERVAL_MS, SIGNALS_PER_TICK } from './engine.constants.js';
import type { KeyRejectedNotice } from './execution/pause-for-rejected-key.js';
import { runOrders } from './execution/run-orders.js';
import { claimNextSignal } from './fan-out/claim-signal.js';
import { fanOutSignal } from './fan-out/fan-out-signal.js';
import { reapStuckSignals } from './fan-out/signal-reaper.js';
import { reconcileWaiting } from './outage/reconcile-waiting.js';
import { runOutageStage } from './outage/run-outage.js';
import { expireProposals } from './proposals/expire-proposals.js';
import { finishApprovals } from './proposals/finish-approvals.js';
import { reconcileProposals } from './proposals/reconcile-proposals.js';

/** Everything one tick of the worker needs. The clock is injected so a test can let time pass. */
export interface EngineDependencies {
  readonly adapters: ExchangeAdapterRegistry<ExchangeAdapter>;
  readonly encryptionKey: Buffer;
  readonly logger: Logger;
  readonly audit: AuditService;
  /** Who may send an order to the real market (the one account the server names; nobody when none is). */
  readonly realMoney: RealMoneyGate;
  /** Names this worker on the signals it claims, so a stuck signal says who held it. */
  readonly workerId: string;
  readonly now: () => Date;
  /** Tells a bot's owner that the bot was stopped because the exchange refused its key. Never rejects. */
  readonly notifyKeyRejected: KeyRejectedNotice;
}

/** The name of an error, and nothing else of it: its message and fields can carry a signed request. */
const errorName = (error: unknown): string => (error instanceof Error ? error.name : 'unknown');

/**
 * One pass of the worker, in this order: give back the signals whose worker went quiet; fan out the signals that are waiting, oldest first
 * (each into one order per automatic bot and one proposal per manual bot that may trade it); finish the approvals whose order was not written,
 * close the proposals that can no longer be traded and the ones whose cap passed; check the markets that do not answer and recover the ones
 * that do (docs/engine.md, ADR-7), and close the waiting orders that can no longer be traded; then work on the bots whose orders are due. A signal that cannot be fanned out is logged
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
      const result = await fanOutSignal({
        signal,
        now: deps.now,
        workerId: deps.workerId,
        logger: deps.logger,
      });
      // A signal put back to wait for an earlier one of its strategy is not done: it is claimed again after a moment.
      if (!result.deferred) signals += 1;
    } catch (error) {
      deps.logger.error(
        { signalId: signal._id.toString(), error: errorName(error) },
        'A signal could not be fanned out; it is left for the reaper',
      );
    }
  }

  // The proposals, each stage on its own like the rest: approvals first, so an order made now is worked on in this very tick.
  for (const [stage, run] of [
    ['finish the approvals', finishApprovals],
    ['close the proposals that cannot be traded', reconcileProposals],
    ['expire the proposals', expireProposals],
  ] as const) {
    try {
      await run({ now: deps.now });
    } catch (error) {
      deps.logger.error({ error: errorName(error) }, `The worker could not ${stage}`);
    }
  }

  // Markets that do not answer, before the orders: an order released now is worked on in this very tick.
  try {
    await runOutageStage(deps);
  } catch (error) {
    deps.logger.error({ error: errorName(error) }, 'The outage stage failed');
  }
  try {
    await reconcileWaiting(deps);
  } catch (error) {
    deps.logger.error({ error: errorName(error) }, 'The check of the waiting orders failed');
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
