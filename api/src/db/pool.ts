import pg from 'pg';
import type { Logger } from 'pino';

export type PoolLogger = Pick<Logger, 'error'>;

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

export function getPool(): pg.Pool {
  if (!sharedPool) {
    throw new Error('The database pool has not been created yet');
  }
  return sharedPool;
}

export async function closePool(): Promise<void> {
  if (!sharedPool) {
    return;
  }
  const pool = sharedPool;
  sharedPool = null;
  await pool.end();
}
