import { Router } from 'express';
import { AppError } from '../errors.js';
import {
  getValidatedParams,
  getValidatedQuery,
  validateParams,
  validateQuery,
} from '../middleware/validate.js';
import { presentRecallDetail, presentRecallListItem } from '../recalls/present.js';
import { findRecallByNumber, listRecalls } from '../recalls/queries.js';
import type { Queryable } from '../recalls/repository.js';
import {
  recallListQuerySchema,
  recallNumberParamsSchema,
  type RecallListQuery,
  type RecallNumberParams,
} from '../recalls/schemas.js';

export function createRecallsRouter(db: Queryable): Router {
  const router = Router();

  router.get('/', validateQuery(recallListQuerySchema), async (_req, res) => {
    const query = getValidatedQuery<RecallListQuery>(res);
    const { rows, total } = await listRecalls(db, query);

    res.json({
      data: rows.map(presentRecallListItem),
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      },
    });
  });

  router.get('/:recallNumber', validateParams(recallNumberParamsSchema), async (_req, res) => {
    const { recallNumber } = getValidatedParams<RecallNumberParams>(res);
    const row = await findRecallByNumber(db, recallNumber);
    if (!row) {
      throw new AppError(404, 'NOT_FOUND', 'Recall not found');
    }
    res.json({ data: presentRecallDetail(row) });
  });

  return router;
}
