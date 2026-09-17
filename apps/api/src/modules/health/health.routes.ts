import { Router } from 'express';

export interface HealthDependencies {
  /** Whether the database is currently usable. Injected so this is testable. */
  readonly isDatabaseConnected: () => boolean;
}

/**
 * Two separate probes, because they answer different questions:
 *
 * - `/health`   liveness:  is the process alive? Never touches the database,
 *               so a database blip does not cause the platform to be restarted.
 * - `/health/ready` readiness: can it actually serve traffic? Reports 503 while
 *               the database is unreachable, so a load balancer stops sending
 *               requests instead of failing them.
 *
 * Both are reachable without auth, so neither reveals versions, hostnames, or
 * any other detail about the runtime.
 */
export const createHealthRouter = ({ isDatabaseConnected }: HealthDependencies): Router => {
  const router = Router();

  router.get('/', (_req, res) => {
    res.json({
      status: 'ok',
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/ready', (_req, res) => {
    const databaseConnected = isDatabaseConnected();

    res.status(databaseConnected ? 200 : 503).json({
      status: databaseConnected ? 'ready' : 'not_ready',
      database: databaseConnected ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
    });
  });

  return router;
};
