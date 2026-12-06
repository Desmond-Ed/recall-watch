import { createApp } from './app.js';
import { getRequiredDatabaseUrl, loadConfig } from './config.js';
import { closePool, createPool } from './db/pool.js';
import { loadRepoEnv } from './env.js';
import { createLogger } from './logger.js';
import { createShutdownHandler } from './shutdown.js';

loadRepoEnv();

let config;
try {
  config = loadConfig();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

const databaseUrl = getRequiredDatabaseUrl(config);
const logger = createLogger(config);
const pool = createPool(databaseUrl, logger, {
  max: config.DB_POOL_MAX,
  statementTimeoutMs: config.DB_STATEMENT_TIMEOUT_MS,
});
const app = createApp({
  logger,
  db: pool,
  allowedOrigins: config.ALLOWED_ORIGINS,
  jsonBodyLimit: config.JSON_BODY_LIMIT,
  writeRateLimit: {
    windowMs: config.WRITE_RATE_LIMIT_WINDOW_MS,
    max: config.WRITE_RATE_LIMIT_MAX,
  },
  writeIpRateLimit: {
    windowMs: config.WRITE_IP_RATE_LIMIT_WINDOW_MS,
    max: config.WRITE_IP_RATE_LIMIT_MAX,
  },
  readRateLimit: {
    windowMs: config.READ_RATE_LIMIT_WINDOW_MS,
    max: config.READ_RATE_LIMIT_MAX,
  },
  trustProxy: config.TRUST_PROXY,
  healthCheckTimeoutMs: config.HEALTH_CHECK_TIMEOUT_MS,
});

const server = app.listen(config.PORT, (error?: Error) => {
  if (error) {
    logger.fatal({ err: error }, 'server failed to start');
    process.exit(1);
  }
  logger.info({ port: config.PORT }, 'server listening');
});

const shutdown = createShutdownHandler({
  server,
  closePool,
  logger,
  exit: (code) => process.exit(code),
  timeoutMs: config.SHUTDOWN_TIMEOUT_MS,
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
