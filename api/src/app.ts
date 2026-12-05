import express, { type Express } from 'express';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import type { Queryable } from './recalls/repository.js';
import { createDrugsRouter } from './routes/drugs.js';
import { createHealthRouter } from './routes/health.js';
import { createRecallsRouter } from './routes/recalls.js';

export interface AppDeps {
  logger: Logger;
  db: Queryable;
  checkDatabase?: () => Promise<void>;
}

export function createApp({ logger, db, checkDatabase }: AppDeps): Express {
  const app = express();

  app.use(
    pinoHttp({
      logger,
      serializers: {
        req: (req) => ({ method: req.method, path: req.url }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  const databaseCheck =
    checkDatabase ??
    (async () => {
      await db.query('SELECT 1');
    });

  app.use('/health', createHealthRouter(logger, databaseCheck));
  app.use('/recalls', createRecallsRouter(db));
  app.use('/drugs', createDrugsRouter(db));
  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
