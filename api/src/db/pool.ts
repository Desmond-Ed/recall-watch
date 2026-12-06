import pg from 'pg';
import type { Logger } from 'pino';

export type PoolLogger = Pick<Logger, 'error'>;

export function isPool(db: pg.Pool | pg.PoolClient): db is pg.Pool {
  return (
    typeof (db as Partial<pg.Pool>).connect === 'function' &&
    typeof (db as { release?: unknown }).release !== 'function'
  );
}

let sharedPool: pg.Pool | null = null;

export function createPool(databaseUrl: string, logger?: PoolLogger): pg.Pool {
  if (sharedPool) {
    return sharedPool;
  }
  const pool = new pg.Pool({ connectionString: databaseUrl });
  pool.on('error', () => {
    logger?.error('Unexpected database pool error');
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
