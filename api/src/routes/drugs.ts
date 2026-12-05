import { Router } from 'express';
import { getValidatedParams, validateParams } from '../middleware/validate.js';
import { presentRecallListItem } from '../recalls/present.js';
import { getDrugSummary, listRecalls } from '../recalls/queries.js';
import type { Queryable } from '../recalls/repository.js';
import { drugNameParamsSchema, type DrugNameParams } from '../recalls/schemas.js';

const RECENT_RECALL_LIMIT = 5;

export function createDrugsRouter(db: Queryable): Router {
  const router = Router();

  router.get('/:name/summary', validateParams(drugNameParamsSchema), async (_req, res) => {
    const { name } = getValidatedParams<DrugNameParams>(res);
    const summary = await getDrugSummary(db, name);
    const recent = await listRecalls(db, { drug: name, page: 1, pageSize: RECENT_RECALL_LIMIT });

    res.json({
      data: {
        drug: name,
        total: summary.total,
        earliestReportDate: summary.earliestReportDate,
        latestReportDate: summary.latestReportDate,
        byClassification: summary.byClassification.map((row) => ({
          classification: row.value,
          count: row.count,
        })),
        byStatus: summary.byStatus.map((row) => ({
          status: row.value,
          count: row.count,
        })),
        recentRecalls: recent.rows.map(presentRecallListItem),
      },
    });
  });

  return router;
}
