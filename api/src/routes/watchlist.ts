import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { getClientId, requireClientId } from '../middleware/clientId.js';
import {
  getValidatedBody,
  getValidatedParams,
  validateBody,
  validateParams,
} from '../middleware/validate.js';
import type { Queryable } from '../recalls/repository.js';
import {
  addWatch,
  getWatchlistAlertRows,
  listWatchlist,
  markWatchlistSeen,
  removeWatch,
} from '../watchlist/queries.js';
import {
  presentNewAlert,
  presentUpdatedAlert,
  presentWatchlistItem,
} from '../watchlist/present.js';
import {
  addWatchlistBodySchema,
  markSeenBodySchema,
  watchlistTermParamsSchema,
  type AddWatchlistBody,
  type MarkSeenBody,
  type WatchlistTermParams,
} from '../watchlist/schemas.js';

export interface WatchlistRouterOptions {
  writeRateLimit?: {
    windowMs: number;
    max: number;
  };
}

export function createWatchlistRouter(db: Queryable, options: WatchlistRouterOptions = {}): Router {
  const router = Router();
  const windowMs = options.writeRateLimit?.windowMs ?? 60_000;
  const max = options.writeRateLimit?.max ?? 60;

  router.use(requireClientId);

  const writeLimiter = rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (_req, res) => getClientId(res),
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many write requests. Try again later.',
        },
      });
    },
  });

  router.get('/alerts', async (_req, res) => {
    const alerts = await getWatchlistAlertRows(db, getClientId(res));
    res.json({
      data: {
        newRecalls: alerts.newRecalls.map(presentNewAlert),
        updatedRecalls: alerts.updatedRecalls.map(presentUpdatedAlert),
      },
    });
  });

  router.post('/alerts/seen', writeLimiter, validateBody(markSeenBodySchema), async (_req, res) => {
    const body = getValidatedBody<MarkSeenBody>(res);
    await markWatchlistSeen(db, getClientId(res), body.drugTerm);
    res.status(204).end();
  });

  router.get('/', async (_req, res) => {
    const items = await listWatchlist(db, getClientId(res));
    res.json({ data: items.map(presentWatchlistItem) });
  });

  router.post('/', writeLimiter, validateBody(addWatchlistBodySchema), async (_req, res) => {
    const body = getValidatedBody<AddWatchlistBody>(res);
    const { row, created } = await addWatch(db, getClientId(res), body.drugTerm);
    res.status(created ? 201 : 200).json({ data: presentWatchlistItem(row) });
  });

  router.delete(
    '/:drugTerm',
    writeLimiter,
    validateParams(watchlistTermParamsSchema),
    async (_req, res) => {
      const params = getValidatedParams<WatchlistTermParams>(res);
      await removeWatch(db, getClientId(res), params.drugTerm);
      res.status(204).end();
    },
  );

  return router;
}
