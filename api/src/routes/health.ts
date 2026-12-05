import { Router } from 'express';
import type { Logger } from 'pino';

export function createHealthRouter(logger: Logger, checkDatabase: () => Promise<void>): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const base = {
      uptimeSeconds: Math.round(process.uptime()),
      time: new Date().toISOString(),
    };

    try {
      await checkDatabase();
      res.json({ status: 'ok', database: 'up', ...base });
    } catch (error) {
      logger.warn({ err: error }, 'database health check failed');
      res.status(503).json({ status: 'degraded', database: 'down', ...base });
    }
  });

  return router;
}
