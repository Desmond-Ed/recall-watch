import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import type { Queryable } from './recalls/repository.js';
import { createDrugsRouter } from './routes/drugs.js';
import { createHealthRouter } from './routes/health.js';
import { createRecallsRouter } from './routes/recalls.js';
import { createWatchlistRouter } from './routes/watchlist.js';

export interface WriteRateLimitOptions {
  windowMs: number;
  max: number;
}

export interface AppOptions {
  allowedOrigins?: string[];
  jsonBodyLimit?: string;
  writeRateLimit?: WriteRateLimitOptions;
}

export interface AppDeps extends AppOptions {
  logger: Logger;
  db: Queryable;
  checkDatabase?: () => Promise<void>;
}

export function createApp({
  logger,
  db,
  checkDatabase,
  allowedOrigins = [],
  jsonBodyLimit = '32kb',
  writeRateLimit = { windowMs: 60_000, max: 60 },
}: AppDeps): Express {
  const app = express();
  const origins = new Set(allowedOrigins);

  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => {
        const requestId = randomUUID();
        res.setHeader('X-Request-Id', requestId);
        return requestId;
      },
      serializers: {
        req: (req) => ({ id: req.id, method: req.method, path: req.url }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        callback(null, origin !== undefined && origins.has(origin));
      },
      methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-Client-Id'],
      exposedHeaders: ['X-Request-Id'],
      maxAge: 600,
    }),
  );

  const databaseCheck =
    checkDatabase ??
    (async () => {
      await db.query('SELECT 1');
    });

  app.use(express.json({ limit: jsonBodyLimit }));
  app.use('/health', createHealthRouter(logger, databaseCheck));
  app.use('/recalls', createRecallsRouter(db));
  app.use('/drugs', createDrugsRouter(db));
  app.use('/watchlist', createWatchlistRouter(db, { writeRateLimit }));
  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
