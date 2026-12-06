import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { type Express } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import type { Queryable } from './recalls/repository.js';
import { createDrugsRouter } from './routes/drugs.js';
import { createHealthRouter } from './routes/health.js';
import { createRecallsRouter } from './routes/recalls.js';
import { createSyncRouter } from './routes/sync.js';
import { createWatchlistRouter } from './routes/watchlist.js';

export interface RateLimitOptions {
  windowMs: number;
  max: number;
}

export type WriteRateLimitOptions = RateLimitOptions;

export interface AppOptions {
  allowedOrigins?: string[];
  jsonBodyLimit?: string;
  writeRateLimit?: RateLimitOptions;
  writeIpRateLimit?: RateLimitOptions;
  readRateLimit?: RateLimitOptions;
  trustProxy?: boolean | number;
  healthCheckTimeoutMs?: number;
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
  writeIpRateLimit = { windowMs: 60_000, max: 120 },
  readRateLimit = { windowMs: 60_000, max: 300 },
  trustProxy = false,
  healthCheckTimeoutMs = 2_000,
}: AppDeps): Express {
  const app = express();
  const origins = new Set(allowedOrigins);

  app.set('trust proxy', trustProxy);

  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => {
        const requestId = randomUUID();
        res.setHeader('X-Request-Id', requestId);
        return requestId;
      },
      serializers: {
        req: (req) => ({
          id: req.id,
          method: req.method,
          path: typeof req.url === 'string' ? req.url.split('?')[0] : req.url,
        }),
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

  const readLimiter = rateLimit({
    windowMs: readRateLimit.windowMs,
    limit: readRateLimit.max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    validate: trustProxy === true ? { trustProxy: false } : undefined,
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Try again later.',
        },
      });
    },
  });

  const databaseCheck =
    checkDatabase ??
    (async () => {
      await db.query('SELECT 1');
    });

  app.use(express.json({ limit: jsonBodyLimit }));
  app.use('/health', createHealthRouter(logger, databaseCheck, healthCheckTimeoutMs));
  app.use('/recalls', readLimiter, createRecallsRouter(db));
  app.use('/drugs', readLimiter, createDrugsRouter(db));
  app.use('/sync', readLimiter, createSyncRouter(db));
  app.use(
    '/watchlist',
    createWatchlistRouter(db, { writeRateLimit, writeIpRateLimit, readLimiter, trustProxy }),
  );
  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
