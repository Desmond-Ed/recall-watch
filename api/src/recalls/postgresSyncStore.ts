import type { Pool } from 'pg';
import type { SyncCounts, SyncStore } from '../services/sync.js';
import { finishSyncRun, startSyncRun, upsertRecalls } from './repository.js';
import type { RecallRow } from './types.js';

// Distinct 2-arg advisory lock keyspace so sync locks never collide with 1-arg watchlist locks.
export const SYNC_LOCK_CLASS_ID = 1001;
export const SYNC_LOCK_KEY_ID = 1;

export function createPostgresSyncStore(pool: Pool): SyncStore {
  return {
    withSyncLock: async <T>(work: () => Promise<T>): Promise<T> => {
      const client = await pool.connect();
      let acquired = false;
      try {
        const result = await client.query<{ acquired: boolean }>(
          'SELECT pg_try_advisory_lock($1::int4, $2::int4) AS acquired',
          [SYNC_LOCK_CLASS_ID, SYNC_LOCK_KEY_ID],
        );
        acquired = result.rows[0]?.acquired === true;
        if (!acquired) {
          throw new Error('Another sync is already running');
        }
        return await work();
      } finally {
        let unlockFailed = false;
        if (acquired) {
          try {
            await client.query('SELECT pg_advisory_unlock($1::int4, $2::int4)', [
              SYNC_LOCK_CLASS_ID,
              SYNC_LOCK_KEY_ID,
            ]);
          } catch {
            // Destroy the session so a potentially locked connection is never returned to the pool.
            unlockFailed = true;
          }
        }
        client.release(unlockFailed);
      }
    },

    startRun: () => startSyncRun(pool),

    finishRunSuccess: async (id: string, counts: SyncCounts) => {
      await finishSyncRun(pool, id, { status: 'success', ...counts });
    },

    finishRunFailure: async (id: string, counts: SyncCounts, message: string) => {
      await finishSyncRun(pool, id, { status: 'failed', ...counts, errorMessage: message });
    },

    upsertPage: async (rows: RecallRow[]) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const written = await upsertRecalls(client, rows);
        await client.query('COMMIT');
        return written;
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // Preserve the original failure when rollback cannot run.
        }
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
