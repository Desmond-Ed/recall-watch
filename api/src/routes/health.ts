import { Router } from 'express';
import type { Logger } from 'pino';

const DEFAULT_HEALTH_CHECK_TIMEOUT_MS = 2_000;

async function withTimeout(checkDatabase: () => Promise<void>, timeoutMs: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      checkDatabase(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error('database health check timed out'));
        }, timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export function createHealthRouter(
  logger: Logger,
  checkDatabase: () => Promise<void>,
  timeoutMs = DEFAULT_HEALTH_CHECK_TIMEOUT_MS,
): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const base = {
      uptimeSeconds: Math.round(process.uptime()),
      time: new Date().toISOString(),
    };

    try {
      await withTimeout(checkDatabase, timeoutMs);
      res.json({ status: 'ok', database: 'up', ...base });
    } catch (error) {
      logger.warn({ err: error }, 'database health check failed');
      res.status(503).json({ status: 'degraded', database: 'down', ...base });
    }
  });

  return router;
}
