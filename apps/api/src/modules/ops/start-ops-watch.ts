import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import { createLetterMailer } from '../../platform/mail/letter/letter-mailer.js';
import { resolveMailer } from '../../platform/mail/resolve-mailer.js';
import { createEngineLoop, type EngineLoop } from '../engine/worker-loop.js';
import { createTellAdmins } from './notify/tell-admins.js';
import { WATCH_INTERVAL_MS } from './ops.constants.js';
import { createOutsidePing } from './ping/outside-ping.js';
import { runWatch } from './watch/run-watch.js';

/**
 * Starts the monitoring in the API's process (docs/deploy.md, "Monitoring"), not the worker's, since the worker is one of the things it
 * watches. Each pass looks, tells, and only when nothing is open sends the sign of life outside. The caller stops it on shutdown.
 */
export const startOpsWatch = ({
  env,
  logger,
}: {
  readonly env: Env;
  readonly logger: Logger;
}): EngineLoop => {
  const now = (): Date => new Date();
  const mailer = createLetterMailer({
    mailer: resolveMailer({ env, logger }),
    webAppUrl: env.WEB_APP_URL,
  });
  const tell = createTellAdmins({ mailer, logger });
  const ping = createOutsidePing({ url: env.OPS_HEARTBEAT_URL, logger, now });
  const watchingSince = now();

  const loop = createEngineLoop({
    tick: async () => {
      const { healthy } = await runWatch({ now, watchingSince, tell });
      if (healthy) await ping();
    },
    intervalMs: WATCH_INTERVAL_MS,
    logger,
  });
  loop.start();
  logger.info({ outsideMonitor: env.OPS_HEARTBEAT_URL !== undefined }, 'Monitoring started');
  return loop;
};
