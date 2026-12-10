import type { ExchangeKeyVerifier } from '../../exchanges/adapter.js';
import { backupSettings, type Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import { createLetterMailer } from '../../platform/mail/letter/letter-mailer.js';
import { resolveMailer } from '../../platform/mail/resolve-mailer.js';
import { createEngineLoop, type EngineLoop } from '../engine/worker-loop.js';
import { createTellAdmins } from './notify/tell-admins.js';
import { OPS_LOOPS, WATCH_INTERVAL_MS } from './ops.constants.js';
import { createOutsidePing } from './ping/outside-ping.js';
import { runWatch } from './watch/run-watch.js';

/**
 * Starts the monitoring in the API's process (docs/deploy.md, "Monitoring"), not the worker's, since the worker is one of the things it
 * watches. Each pass looks, tells, and only when nothing is open sends the sign of life outside. The caller stops it on shutdown.
 */
export const startOpsWatch = ({
  env,
  logger,
  adapters,
}: {
  readonly env: Env;
  readonly logger: Logger;
  /** The adapters this deployment has switched on: their markets are the ones watched. */
  readonly adapters: readonly Pick<ExchangeKeyVerifier, 'id' | 'network'>[];
}): EngineLoop => {
  const now = (): Date => new Date();
  const mailer = createLetterMailer({
    mailer: resolveMailer({ env, logger }),
    webAppUrl: env.WEB_APP_URL,
  });
  const tell = createTellAdmins({ mailer, logger });
  const ping = createOutsidePing({ url: env.OPS_HEARTBEAT_URL, logger, now });
  const watchingSince = now();
  const markets = adapters.map(({ id, network }) => ({ exchange: id, network }));
  // The copy is watched only where one is made: a development machine with no BACKUP_* settings has no copy to be silent about.
  const loops = OPS_LOOPS.filter((loop) => loop !== 'backup' || backupSettings(env) !== null);

  const loop = createEngineLoop({
    tick: async () => {
      // Caught here so the log names the monitoring: the loop's own message speaks of the worker.
      try {
        const { healthy } = await runWatch({ now, watchingSince, markets, tell, loops });
        if (healthy) await ping();
      } catch (error) {
        logger.error(
          { error: error instanceof Error ? error.name : 'unknown' },
          'A look of the monitoring failed',
        );
      }
    },
    intervalMs: WATCH_INTERVAL_MS,
    logger,
  });
  loop.start();
  logger.info({ outsideMonitor: env.OPS_HEARTBEAT_URL !== undefined }, 'Monitoring started');
  return loop;
};
