import pg from 'pg';
import type { Logger } from 'pino';

export type PoolLogger = Pick<Logger, 'error'>;

export interface PoolOptions {
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
  statementTimeoutMs?: number;
}

const DEFAULT_POOL_MAX = 10;
const DEFAULT_IDLE_TIMEOUT_MS = 30_000;
const DEFAULT_CONNECTION_TIMEOUT_MS = 5_000;

export function isPool(db: pg.Pool | pg.PoolClient): db is pg.Pool {
  return (
    typeof (db as Partial<pg.Pool>).connect === 'function' &&
    typeof (db as { release?: unknown }).release !== 'function'
  );
}

let sharedPool: pg.Pool | null = null;

export function createPool(
  databaseUrl: string,
  logger?: PoolLogger,
  options: PoolOptions = {},
): pg.Pool {
  if (sharedPool) {
    return sharedPool;
  }
  const poolConfig: pg.PoolConfig = {
    connectionString: databaseUrl,
    max: options.max ?? DEFAULT_POOL_MAX,
    idleTimeoutMillis: options.idleTimeoutMillis ?? DEFAULT_IDLE_TIMEOUT_MS,
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? DEFAULT_CONNECTION_TIMEOUT_MS,
  };
  if (options.statementTimeoutMs !== undefined) {
    poolConfig.statement_timeout = options.statementTimeoutMs;
  }
  const pool = new pg.Pool(poolConfig);
  pool.on('error', (err) => {
    logger?.error({ err }, 'Unexpected database pool error');
  });
  sharedPool = pool;
  return pool;
}

export async function closePool(): Promise<void> {
  if (!sharedPool) {
    return;
  }
  const pool = sharedPool;
  sharedPool = null;
  await pool.end();
}
