import { Router } from 'express';
import { getSyncStatus } from '../recalls/queries.js';
import type { Queryable } from '../recalls/repository.js';

export function createSyncRouter(db: Queryable): Router {
  const router = Router();

  router.get('/status', async (_req, res) => {
    const status = await getSyncStatus(db);
    res.json({ data: status });
  });

  return router;
}
