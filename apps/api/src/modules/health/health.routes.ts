import { Router } from 'express';

/**
 * Liveness endpoint. Deliberately reveals nothing about internals - no versions,
 * no dependency status, no hostnames - because it is reachable without auth.
 */
export const createHealthRouter = (): Router => {
  const router = Router();

  router.get('/', (_req, res) => {
    res.json({
      status: 'ok',
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  return router;
};
